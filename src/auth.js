import jwt from 'jsonwebtoken';

// 로그인 성공 시 JWT 발급
export function createAccessToken(user, secret){
    return jwt.sign({}, secret, {
        algorithm: 'HS256',
        subject: String(user.id),
        issuer:'home-life',
        audience: 'home-life-web',
        expiresIn: '30m'
    });
}

// JWT 검증 미들웨어
export function authMiddleware(db, secret){
    return (req, res, next) => {
        // 요청 헤더에서 토큰 가져오기
        const header = req.get('Authorization') || '';

        console.log('Autorization 확인:', {
            exists: header.length > 0,
            startsWithBearer: header.startsWith('Bearer'),
            length: header.length
        });

        if (!header.startsWith('Bearer ')){
            return res.status(401).json({
                message: '로그인이 필요합니다.'
            });
        }try{
            // JWT 검증
            const payload = jwt.verify(header.slice(7), secret,{
                algorithms:['HS256'],
                issuer: 'home-life',
                audience: 'home-life-web'
            });
            // 토큰에 저장된 사용자 ID 검사
            if (typeof payload !== 'object' || !/^[1-9]\d*$/.test(payload.sub || '') ||
            !Number.isSafeInteger(Number(payload.sub)) || typeof payload.exp !== 'number') {
                throw new Error('JWT 사용자 정보 오류');
            }

            // DB에서 사용자 조회
            const user = db.prepare('SELECT id, username, nickname, character_type, coins FROM users WHERE id = ?').get(Number(payload.sub));
            if (!user){ throw new Error('사용자를 찾을 수 없습니다.');}
            // 인증된 사용자 정보 저장
            req.user = user;
            next(); 
        } catch(error){
            return res.status(401).json({message:error.name === 'TokenExpiredError'
                ? '로그인이 만료되었습니다.' : '유효하지 않은 로그인 정보입니다.'
            });
        }
    };
}