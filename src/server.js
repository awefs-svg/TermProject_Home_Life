import express from 'express';
import { openDb } from './db.js';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
// timingSafeEqual() : 두 해시를 비교할 때 비교 시간의 차이를 줄이는 함수
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAccessToken, authMiddleware } from './auth.js';

import { registerFarmRoutes } from './farm.js';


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
        const result = db.prepare(`
            INSERT INTO users (username, password_hash, coins)
            VALUES (?, ?, 200)
        `).run(username, storedPassword);

        // 추가: 신규 회원 정보 조회
        const user = db.prepare(`
            SELECT id, username, nickname, character_type, coins
            FROM users
            WHERE id = ?
        `).get(Number(result.lastInsertRowid));

        // 회원가입 성공 시 JWT 발급
        const accessToken = createAccessToken(user, secret);

        // 회원가입 완료 후 자동 로그인에 필요한 정보 반환
        return res.status(201).json({
            message: '회원가입이 완료되었습니다.',
            accessToken,
            user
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

// 선택 가능한 캐릭터 종류 및 성별
const characterTypes = {
    male_1: '남성',
    male_2: '남성',
    female_1: '여성',
    female_2: '여성'
};

const PROFILE_CHANGE_COST = 5000;

// 프로필 설정 및 수정 API
app.put('/api/me/profile', requireAuth, (req, res) => {
    const { nickname, character_type } = req.body ?? {};

    // 닉네임 검사
    if (
        typeof nickname !== 'string' ||
        nickname.trim().length < 2 ||
        nickname.trim().length > 10
    ) {
        return res.status(400).json({message: '닉네임은 2~10자로 입력해주세요.'});
    }

    // 캐릭터 종류 검사
    if (
        typeof character_type !== 'string' ||
        !Object.hasOwn(characterTypes, character_type)
    ) {
        return res.status(400).json({message: '올바른 캐릭터를 선택해주세요.'});
    }
    try {
        db.exec('BEGIN IMMEDIATE');
        // 현재 사용자 정보 조회
        const currentUser = db.prepare(`
            SELECT id, username, nickname,
                   character_type, coins
            FROM users
            WHERE id = ?
        `).get(req.user.id);
        if (!currentUser) {
            db.exec('ROLLBACK');

            return res.status(404).json({
                message: '사용자 정보를 찾을 수 없습니다.'
            });
        }
        // 최초 프로필 설정 여부 확인
        const isFirstSetup = !(
            typeof currentUser.nickname === 'string' &&
            currentUser.nickname.trim().length >= 2 &&
            currentUser.nickname.trim().length <= 10 &&
            Object.hasOwn(
                characterTypes,
                currentUser.character_type
            )
        );

        // 변경 비용 계산
        let changeCost = 0;

        if (!isFirstSetup) {
            if (currentUser.nickname !== nickname.trim()) {
                changeCost += PROFILE_CHANGE_COST;
            }
            if (currentUser.character_type !== character_type) {
                changeCost += PROFILE_CHANGE_COST;
            }
        }

        // 코인 부족 검사
        if (currentUser.coins < changeCost) {
            db.exec('ROLLBACK');

            return res.status(400).json({
                message: '프로필 변경에 필요한 코인이 부족합니다.'
            });
        }        
        // 로그인한 사용자의 프로필만 수정
        db.prepare(`
            UPDATE users
            SET nickname = ?, character_type = ?, coins = coins - ?
            WHERE id = ?
        `).run(
            nickname.trim(),
            character_type,
            changeCost,
            req.user.id
        );

        // 변경된 사용자 정보 조회
        const user = db.prepare(`
            SELECT id, username, nickname,
                   character_type, coins
            FROM users
            WHERE id = ?
        `).get(req.user.id);

        db.exec('COMMIT');
        return res.json({
            message: '프로필이 저장되었습니다.',
            change_cost: changeCost,
            user: {
                ...user,
                gender: characterTypes[user.character_type]
            }
        });
    } catch (error) {
        if (db.isTransaction){
            db.exec('ROLLBACK');
        }
        console.error('프로필 저장 오류:', error);
        return res.status(500).json({message: '프로필 저장 중 오류가 발생했습니다.'});
    }
});

// 로그인한 사용자 정보 조회
app.get('/api/me', requireAuth, (req, res) => {
    const user = req.user;
    // 캐릭터에 따른 성별 반환
    res.json({
        ...user,
        gender: Object.hasOwn(characterTypes, user.character_type)
            ? characterTypes[user.character_type]
            : null
    });
});

// 보관함 조회
app.get('/api/inventory', requireAuth, (req, res) => {
    try{
        const inventory = db.prepare(`
            SELECT inv.id AS inventory_id,
                   inv.item_id,
                   items.name,
                   items.category,
                   items.subcategory,
                   items.buy_price,
                   items.width,
                   items.height,
                   items.image_path,
                   p.area,
                   p.grid_x,
                   p.grid_y,
                   p.rotated
            FROM inventory_items AS inv
            JOIN items ON inv.item_id = items.id
            LEFT JOIN item_placements AS p
                ON inv.id = p.inventory_item_id
            WHERE inv.user_id = ?
            ORDER BY inv.id
        `).all(req.user.id);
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

// 벽지 및 바닥 적용 API
app.post('/api/inventory/design', requireAuth, (req, res) => {
    const { inventory_id } = req.body ?? {};
    if (!Number.isSafeInteger(inventory_id) ||
        inventory_id <= 0){
        return res.status(400).json({
            message: '올바른 아이템을 선택해주세요.'
        });
    }
    try{
        db.exec('BEGIN IMMEDIATE');
        // 사용자 소유 아이템 조회
        const item = db.prepare(`
            SELECT inv.id, items.category,
                   items.subcategory,
                   items.width, items.height
            FROM inventory_items AS inv
            JOIN items ON inv.item_id = items.id
            WHERE inv.id = ? AND inv.user_id = ?
        `).get(inventory_id, req.user.id);

        if (!item){
            db.exec('ROLLBACK');
            return res.status(404).json({
                message: '보유한 아이템이 아닙니다.'
            });
        }

        // 벽지 또는 바닥인지 확인
        const isWallpaper =
            item.category === 'wall' &&
            item.subcategory === 'wallpaper';
        const isFloor = item.category === 'floor';

        if ((!isWallpaper && !isFloor) ||
            item.width !== null ||
            item.height !== null){
            db.exec('ROLLBACK');
            return res.status(400).json({
                message: '디자인 변경 상품이 아닙니다.'
            });
        }
        const area = isWallpaper ? 'wall' : 'inside';
        // 기존에 적용한 동일 종류의 디자인 회수
        db.prepare(`
            DELETE FROM item_placements
            WHERE inventory_item_id IN (
                SELECT inv.id
                FROM inventory_items AS inv
                JOIN items ON inv.item_id = items.id
                WHERE inv.user_id = ?
                  AND items.category = ?
                  AND items.width IS NULL
                  AND items.height IS NULL
            )
        `).run(req.user.id, item.category);
        // 새로운 디자인 적용
        db.prepare(`
            INSERT INTO item_placements
                (inventory_item_id, area,
                 grid_x, grid_y, rotated)
            VALUES (?, ?, 0, 0, 0)
        `).run(inventory_id, area);
        db.exec('COMMIT');
        return res.status(200).json({ message: '디자인이 변경되었습니다.' });
    }catch(error){
        if (db.isTransaction){
            db.exec('ROLLBACK');
        }
        console.error('디자인 변경 오류:', error);
        return res.status(500).json({
            message: '디자인 변경 중 오류가 발생했습니다.'
        });
    }
});

// 밭에 재배 중인 작물이 있는지 확인
function hasGrowingCrop(inventoryId) {
    const crop = db.prepare(`
        SELECT id FROM crops
        WHERE plot_inventory_id = ?
    `).get(inventoryId);

    return Boolean(crop);
}

// 구매한 아이템 배치 API
function savePlacement(req, res){
    const { inventory_id, area, grid_x, grid_y, rotated } = req.body ?? {};
    // 설치와 이동 요청 구분
    const isMoving = req.method === "PUT";

    // 배치 영역별 격자 크기
    const gridSizes = {
        inside: {columns: 8, rows: 6},
        wall: {columns:8 , rows: 2},
        garden: { columns: 8, rows: 6 }
    }
    console.log('배치 요청 데이터:', req.body)
    // 요청 데이터 검사
    if (!Number.isSafeInteger(inventory_id) ||
        inventory_id <= 0 ||
        !Number.isSafeInteger(grid_x) ||
        !Number.isSafeInteger(grid_y) ||
        grid_x < 0 || grid_y < 0 ||
        !['inside', 'wall', 'garden'].includes(area) ||
        ![0, 1].includes(rotated)) {
        return res.status(400).json({message: '올바른 배치 정보를 입력해주세요.'});
    }
    try {
        db.exec('BEGIN IMMEDIATE');
        // 사용자 소유 아이템인지 확인
        const item = db.prepare(`
            SELECT inv.id, items.category,
                   items.width, items.height
            FROM inventory_items AS inv
            JOIN items ON inv.item_id = items.id
            WHERE inv.id = ? AND inv.user_id = ?
        `).get(inventory_id, req.user.id);

        if (!item) {
            db.exec('ROLLBACK');
            return res.status(404).json({message: '보유한 아이템이 아닙니다.'});
        }

        // 상품 카테고리별 배치 영역 검사
        const allowedArea =
            item.category === 'furniture' ||
            item.category === 'decoration' ? 'inside'
            : item.category === 'wall' ? 'wall'
            : ['yard', 'outdoor', 'plot'].includes(item.category) ? 'garden' : null;
        if (allowedArea !== area ||
            !item.width || !item.height) {
            db.exec('ROLLBACK');
            return res.status(400).json({ message: '해당 영역에 설치할 수 없는 상품입니다.' });
        }

        // 이미 설치된 아이템인지 확인
        const existing = db.prepare(`
            SELECT id FROM item_placements
            WHERE inventory_item_id = ?
        `).get(inventory_id);

        if (!isMoving && existing) {
            db.exec('ROLLBACK');
            return res.status(409).json({message: '이미 설치된 아이템입니다.'});
        }

        if (isMoving && !existing) {
            db.exec('ROLLBACK');
            return res.status(400).json({message: '설치되지 않은 아이템입니다.'});
        }
        // 작물이 심어진 밭은 이동 불가능
        if (isMoving && hasGrowingCrop(inventory_id)) {
            db.exec('ROLLBACK');
            return res.status(409).json({message: '작물을 수확한 후 밭을 이동할 수 있습니다.'});
        }        

        // 회전 상태에 따른 아이템 크기
        const width = rotated ? item.height : item.width;
        const height = rotated ? item.width : item.height;

        // 배치 영역별 격자 범위 검사
        const grid = gridSizes[area];
        if (grid_x + width > grid.columns ||
            grid_y + height > grid.rows) {
            db.exec('ROLLBACK');
            return res.status(400).json({ message: '배치 영역을 벗어났습니다.' });
        }

        // 동일한 영역에 설치된 아이템 조회
        const placements = db.prepare(`
            SELECT p.grid_x, p.grid_y, p.rotated,
                items.width, items.height
            FROM item_placements AS p
            JOIN inventory_items AS inv
                ON p.inventory_item_id = inv.id
            JOIN items ON inv.item_id = items.id
            WHERE inv.user_id = ?
            AND p.area = ?
            AND inv.id != ?
            AND items.width IS NOT NULL
            AND items.height IS NOT NULL`).all(req.user.id, area, inventory_id);

        // 기존 아이템과 충돌하는지 확인
        for (const placed of placements) {
            const placedWidth = placed.rotated ? placed.height : placed.width;
            const placedHeight = placed.rotated ? placed.width : placed.height;

            const collision =
                grid_x < placed.grid_x + placedWidth &&
                grid_x + width > placed.grid_x &&
                grid_y < placed.grid_y + placedHeight &&
                grid_y + height > placed.grid_y;

            if (collision) {
                db.exec('ROLLBACK');
                return res.status(409).json({message: '다른 가구와 배치 위치가 겹칩니다.'});
            }
        }
        // 기존 아이템 위치 변경
        if (isMoving){
            db.prepare(`
                UPDATE item_placements
                SET area = ?, grid_x = ?,
                    grid_y = ?, rotated = ?
                WHERE inventory_item_id = ?
            `).run(area, grid_x, grid_y, rotated, inventory_id);
        }
        // 배치 정보 DB 저장
        else{
            db.prepare(`
                INSERT INTO item_placements
                    (inventory_item_id, area,
                    grid_x, grid_y, rotated)
                VALUES (?, ?, ?, ?, ?)
            `).run(inventory_id, area, grid_x, grid_y, rotated);
        }
        db.exec('COMMIT');
        return res.status(isMoving ? 200 : 201 ).json({
            message: isMoving ? '가구 위치가 변경되었습니다.' : '가구가 배치되었습니다.'});
    } catch (error) {
        if (db.isTransaction) {
            db.exec('ROLLBACK');
        }
        console.error('가구 배치 오류:', error);
        return res.status(500).json({message: '가구 배치 중 오류가 발생했습니다.'});
    }
}

// 신규 가구 설치
app.post('/api/inventory/place', requireAuth, savePlacement);

// 기존 가구 이동
app.put('/api/inventory/place', requireAuth, savePlacement);

// 가구 보관함으로 회수
app.delete('/api/inventory/place/:id', requireAuth, (req, res) => {

    const inventoryId = Number(req.params.id);

    if (!Number.isSafeInteger(inventoryId) || inventoryId <= 0){
        return res.status(400).json({
            message: '잘못된 아이템 정보입니다.'
        });
    }

    try{
        db.exec('BEGIN IMMEDIATE');
        // 사용자 소유권 확인
        const item = db.prepare(`
            SELECT id FROM inventory_items
            WHERE id = ? AND user_id = ?
        `).get(inventoryId, req.user.id);
        if (!item) {
            db.exec('ROLLBACK');
            return res.status(404).json({
                message: '회수할 수 없는 아이템입니다.'
            });
        }
        // 재배 중인 밭 회수 제한
        if (hasGrowingCrop(inventoryId)) {
            db.exec('ROLLBACK');
            return res.status(409).json({
                message: '작물을 수확한 후 밭을 회수할 수 있습니다.'
            });
        }
        // 자신의 아이템 배치 정보만 삭제
        const result = db.prepare(`
            DELETE FROM item_placements
            WHERE inventory_item_id IN (
                SELECT id FROM inventory_items
                WHERE id = ? AND user_id = ?
            )
        `).run(inventoryId, req.user.id);

        if (result.changes === 0){
            return res.status(404).json({
                message: '회수할 수 없는 아이템입니다.'
            });
        }

        return res.json({
            message: '보관함으로 회수했습니다.'
        });

    }catch(error){
        if (db.isTransaction){
            db.exec('ROLLBACK');
        }
        console.error('가구 회수 오류:', error);

        return res.status(500).json({
            message: '가구 회수 중 오류가 발생했습니다.'
        });
    }
});

// 추가: 보유 아이템 판매
app.post('/api/inventory/sell', requireAuth, (req, res) => {
    const { inventory_id } = req.body ?? {};
    if (!Number.isSafeInteger(inventory_id) || inventory_id <= 0){
        return res.status(400).json({
            message: '잘못된 아이템 정보입니다.'
        });
    }
    try{
        db.exec('BEGIN IMMEDIATE');
        // 사용자 소유 아이템 및 구매 가격 확인
        const item = db.prepare(`
            SELECT inv.id, items.name, items.buy_price
            FROM inventory_items AS inv
            JOIN items ON inv.item_id = items.id
            WHERE inv.id = ? AND inv.user_id = ?
        `).get(inventory_id, req.user.id);

        if (!item){
            db.exec('ROLLBACK');

            return res.status(404).json({
                message: '판매할 수 없는 아이템입니다.'
            });
        }
        // 재배 중인 밭 판매 제한
        if (hasGrowingCrop(inventory_id)){
            db.exec('ROLLBACK');
            return res.status(409).json({meeage:'작물을 수확한 후 밭을 판매할 수 있습니다.'});
        }
        // 구매 가격의 50% 지급
        const sellPrice = Math.floor(item.buy_price / 2);
        // 설치된 아이템이라면 배치 정보 제거
        db.prepare(`
            DELETE FROM item_placements
            WHERE inventory_item_id = ?
        `).run(inventory_id);
        // 보관함에서 아이템 제거
        db.prepare(`
            DELETE FROM inventory_items
            WHERE id = ? AND user_id = ?
        `).run(inventory_id, req.user.id);
        // 판매 금액 지급
        db.prepare(`
            UPDATE users
            SET coins = coins + ?
            WHERE id = ?
        `).run(sellPrice, req.user.id);

        const user = db.prepare(`
            SELECT coins FROM users WHERE id = ?
        `).get(req.user.id);
        db.exec('COMMIT');
        return res.json({
            message: item.name + ' 판매 완료',
            sell_price: sellPrice,
            coins: user.coins
        });
    }catch(error){
        if (db.isTransaction){
            db.exec('ROLLBACK');
        }
        console.error('아이템 판매 오류:', error);
        return res.status(500).json({
            message: '아이템 판매 중 오류가 발생했습니다.'
        });
    }
});

// 농사 시스템 API 등록
registerFarmRoutes(app, db, requireAuth);

// app.listen() = 서버 실행
app.listen(port, ()=>{console.log('서버가 실행되었습니다.');});

