import express from 'express';
import { openDb } from './db.js';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
// timingSafeEqual() : 두 해시를 비교할 때 비교 시간의 차이를 줄이는 함수
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAccessToken, authMiddleware } from './auth.js';

const app = express();
const port = 3000;
const db = openDb();

// JWT 비밀키 파일 경로
const keyPath = fileURLToPath(new URL('../data/jwt-secret.txt', import.meta.url));
// 환경 변수에 비밀키가 있으면 우선 사용
let secret = process.env.JWT_SECRET;

if(!secret){
    try{
        // 기존 비밀키 읽기
        secret = readFileSync(keyPath,'utf8').trim();
    } catch(error){
        if(error.code !== 'ENOENT' ) throw error;
        // 비밀키 파일이 없으면 새로 생성
        secret = randomBytes(48).toString('hex');
        writeFileSync(keyPath, secret, {mode:0o600, flag: 'wx'});
    }
}
if (secret.length<32){
    throw new Error('JWT_SECRET은 32자 이상이어야 합니다.')
}

// JWT 인증 미들웨어 생성
const requireAuth = authMiddleware(db, secret);

// app.use : Express 애플리케이션에 미들웨어를 등록하는 함수
app.use(express.json()); // => POST /api/signup으로 전송한 아이디와 비밀번호를 req.body에서 읽을 수 있음
// express.static('public') : public 폴더의 파일을 브라우저에 제공하는 기능
app.use(express.static('public'));

// 상품 목록 조회
app.get('/api/items', (req, res) => {
    const items = db.prepare('SELECT * FROM items ORDER BY id').all();
    res.json(items);
});

// 회원가입 API
app.post('/api/signup', (req, res) => {
    const { username, password } = req.body ?? {};
    // 아이디 및 비밀번호 입력 확인
    if( typeof username !== 'string' || !/^[a-zA-Z0-9]{3,20}$/.test(username) ||
        typeof password !== 'string' || password.length < 8 || password.length > 80) 
        {
            return res.status(400).json({ message: '아이디는 영문 및 숫자 3~20자, 비밀번호는 8~80자로 입력해주세요.' });
    }

    // 아이디 중복 확인
    const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if(existingUser) {
        return res.status(409).json({ message: '이미 사용중인 아이디입니다.' });
    }

    // 비밀번호 해시 생성
    const salt = randomBytes(16).toString('hex');
    const passwordHash = scryptSync(password, salt, 64).toString('hex');
    const storedPassword = `${salt}:${passwordHash}`;

    try{
        // 신규 회원에게 200G 지급
        const result = db.prepare
        ('INSERT INTO users (username, password_hash, coins) VALUES (?, ?, 200)')
        .run(username, storedPassword);
        return res.status(201).json({ message: '회원가입이 완료되었습니다.',
            user:{
                id: Number(result.lastInsertRowid),
                username,
                coins: 200
            }
        });
    } catch (error) {
        console.error('회원가입 오류:', error);

        return res.status(500).json({ message: '회원가입 중 오류가 발생했습니다.' });
    }
});

// 로그인 API
app.post('/api/login', (req, res) => { 
    const {username, password} = req.body ?? {};

    // 로그인 입력값 확인
    if (typeof username !== 'string' ||
        typeof password !== 'string' ||
        username.length > 20 ||
        password.length > 80) {
            return res.status(400).json({message: '아이디와 비밀번호를 확인해주세요.'});
        }
    // 사용자 조회
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user){
        return res.status(401).json({message: '아이디 또는 비밀번호가 올바르지 않습니다.'});
    }
    try {
        //저장된 salt와 해시 분리
        const [salt, savedHash] = user.password_hash.split(':');
        if (!salt || !savedHash){ throw new Error('비밀번호 저장 형식 오류')}
        // 입력한 비밀번호 해시 생성
        const inputHash = scryptSync(password, salt, 64);
        const storedHash = Buffer.from(savedHash, 'hex');

        // 비밀번호 비교
        const isMatch = inputHash.length === storedHash.length &&
                        timingSafeEqual(inputHash, storedHash);
        if (!isMatch){return res.status(401).json({message: '아이디 또는 비밀번호가 올바르지 않습니다.'});}

        // 비밀번호 검증 성공 후 JWT 생성
        const accessToken = createAccessToken(user, secret);

        // 로그인 확인 응답
        return res.json({
            message: '아이디와 비밀번호가 확인되었습니다.',
            accessToken,
            user: { id : user.id,
                username: user.username,
                nickname: user.nickname,
                character_type: user.character_type,
                coins: user.coins }
        });
    } catch (error){
        console.error('로그인 오류:', error);
        return res.status(500).json({message: '로그인 처리 중 오류가 발생했습니다.'});
    }
});

// 로그인한 사용자 정보 조회
app.get('/api/me', requireAuth, (req, res) => {res.json(req.user);});

// 보관함 조회
app.get('/api/inventory', requireAuth,(req, res) => { 
    try{
        const inventory = db.prepare(`SELECT inv.id AS inventory_id, inv.item_id, items.name,items.category, 
            items.subcategory, items.width, items.height, items.image_path,p.area,p.grid_x,p.grid_y,p.rotated
            FROM inventory_items AS inv
            JOIN items ON inv.item_id = items.id
            LEFT JOIN item_placements AS p ON inv.id = p.inventory_item_id
            WHERE inv.user_id = ?
            ORDER BY inv.id`).all(req.user.id);
        res.json(inventory);
    } catch(error){
        console.error('보관함 조회 오류:', error);
        res.status(500).json({message:'보관함 조회 중 오류가 발생했습니다.'});
    }
});

// 상점에서 아이템 구매
app.post('/api/shop/buy', requireAuth, (req, res) => {
    const {itemId} = req.body ?? {};
    // 상품 ID 검사
    if (!Number.isSafeInteger(itemId) || itemId <= 0){
        return res.status(400).json({message: '올바른 상품을 선택해주세요.'});
    }
    // 트랜잭션 시작 여부 확인
    let transactionStrarted = false;
    try {
        // 구매 중 코인과 인벤토리가 함께 변경되도록 트랜잭션 시작
        db.exec('BEGIN IMMEDIATE');
        transactionStrarted = true;
        // 상품 정보 조회
        const item = db.prepare(
            'SELECT id, name, buy_price FROM items WHERE id = ?'
        ).get(itemId);
        if (!item){
            db.exec('ROLLBACK');
            transactionStrarted = false;
            return res.status(400).json({message: '존재하지 않는 상품입니다.'});
        }
        // 코인이 충분할 때만 차감
        const updateResult = db.prepare(`UPDATE users
            SET coins = coins - ?
            WHERE id = ? AND coins >= ?`).run(item.buy_price, req.user.id, item.buy_price);
        
        // 코인이 부족한 경우
        if (updateResult.changes === 0){
            db.exec('ROLLBACK');
            transactionStrarted = false;
            return res.status(400).json({message: '코인이 부족합니다.'});
        }
        // 구매한 아이템을 보관함에 등록
        const result = db.prepare(`INSERT INTO inventory_items (user_id, item_id)
                                    VALUES (?, ?)`).run(req.user.id, item.id);
        // 변경된 코인 조회
        const user = db.prepare('SELECT coins FROM users WHERE id = ?').get(req.user.id);

        // 코인 차감과 아이템 지급 확정
        db.exec('COMMIT');
        transactionStrarted = false;
        res.status(201).json({
            message:'상품 구매가 완료되었습니다.',
            inventory_id: Number(result.lastInsertRowid),
            item:{
                id: item.id,
                name: item.name,
                price: item.buy_price
            },
            coins: user.coins
        });
    }catch(error){
        // 오류가 발생하면 트랜잭션 되돌리기
        if(db.isTransaction){
            try{
                db.exec('ROLLBACK');
            }catch(rollbackError){
                console.error('구매 롤백 오류:', rollbackError);
            }
        }
        // 오류 응답 반환
        console.error('상품 구매 오류:', error);
        return res.status(500).json({message: '상품 구매 중 오류가 발생했습니다.'});
    }
});

// app.listen() = 서버 실행
app.listen(port, ()=>{console.log('서버가 실행되었습니다.');});

