// 농사 시스템 API

// 시세 변경 주기: 5분
const MARKET_INTERVAL = 5 * 60 * 1000;

// 작물의 현재 판매 시세 계산
function getMarketPrice(itemId, basePrice, now = Date.now()) {
    const period = Math.floor(now / MARKET_INTERVAL);
    // 시간 구간과 상품 ID를 기반으로 가격 변동
    const value = Math.sin(
        period * 12.9898 + itemId * 78.233
    ) * 43758.5453;
    const random = value - Math.floor(value);
    // 기본 판매가의 50~250%
    const multiplier = 0.5 + random * 2;

    return Math.max(1, Math.round(basePrice * multiplier));
}

// 농사 API 등록
export function registerFarmRoutes(app, db, requireAuth) {
    // 재배 중인 작물 조회
    app.get('/api/farm/crops', requireAuth, (req, res) => {
        try {
            const crops = db.prepare(`
                SELECT
                    c.*,
                    items.name,
                    items.grow_minutes
                FROM crops c
                JOIN inventory_items inv
                    ON inv.id = c.plot_inventory_id
                JOIN items
                    ON items.id = c.seed_item_id
                WHERE inv.user_id = ?
            `).all(req.user.id);
            res.json(crops);
        } catch (error) {
            console.error(error);
            res.status(500).json({message: '작물 조회에 실패했습니다.'});
        }
    });

    // 씨앗 심기
    app.post('/api/farm/plant', requireAuth, (req, res) => {
        const { plot_id, seed_id } = req.body ?? {};
        if (!Number.isSafeInteger(plot_id) ||
            !Number.isSafeInteger(seed_id) ||
            plot_id <= 0 || seed_id <= 0) {

            return res.status(400).json({message: '잘못된 요청입니다.'});
        }
        try {
            db.exec('BEGIN IMMEDIATE');
            // 본인이 정원에 설치한 밭인지 확인
            const plot = db.prepare(`
                SELECT inv.id
                FROM inventory_items inv
                JOIN items ON items.id = inv.item_id
                JOIN item_placements p
                    ON p.inventory_item_id = inv.id
                WHERE inv.id = ?
                    AND inv.user_id = ?
                    AND items.category = 'plot'
                    AND p.area = 'garden'
            `).get(plot_id, req.user.id);

            if (!plot) {
                db.exec('ROLLBACK');
                return res.status(404).json({message: '사용 가능한 밭이 없습니다.'});
            }

            // 이미 작물이 심어진 밭인지 확인
            const existing = db.prepare(`
                SELECT id FROM crops
                WHERE plot_inventory_id = ?
            `).get(plot_id);

            if (existing) {
                db.exec('ROLLBACK');
                return res.status(409).json({message: '이미 작물이 재배 중입니다.'});
            }

            // 보관 중인 본인 씨앗 확인
            const seed = db.prepare(`
                SELECT
                    inv.id,
                    inv.item_id,
                    items.grow_minutes
                FROM inventory_items inv
                JOIN items ON items.id = inv.item_id
                LEFT JOIN item_placements p
                    ON p.inventory_item_id = inv.id
                WHERE inv.id = ?
                    AND inv.user_id = ?
                    AND items.category = 'seed'
                    AND p.id IS NULL
            `).get(seed_id, req.user.id);

            if (!seed || !seed.grow_minutes) {
                db.exec('ROLLBACK');
                return res.status(400).json({ message: '사용 가능한 씨앗이 없습니다.' });
            }

            const plantedAt = Date.now();
            const readyAt =
                plantedAt + seed.grow_minutes * 60000;

            // 씨앗 1개 소모
            db.prepare(`
                DELETE FROM inventory_items
                WHERE id = ? AND user_id = ?
            `).run(seed_id, req.user.id);

            // 재배 정보 저장
            db.prepare(`
                INSERT INTO crops (
                    plot_inventory_id,
                    seed_item_id,
                    planted_at,
                    ready_at
                )
                VALUES (?, ?, ?, ?)
            `).run(
                plot_id,
                seed.item_id,
                plantedAt,
                readyAt
            );
            db.exec('COMMIT');
            res.status(201).json({message: '씨앗을 심었습니다.', ready_at: readyAt});

        } catch (error) {
            if (db.isTransaction) {
                db.exec('ROLLBACK');
            }
            console.error(error);
            res.status(500).json({ message: '씨앗 심기에 실패했습니다.'});
        }
    });

    // 작물 수확
    app.post('/api/farm/harvest', requireAuth, (req, res) => {
        const { plot_id, crop_id } = req.body ?? {};

        if (!Number.isSafeInteger(plot_id) ||
            !Number.isSafeInteger(crop_id) ||
            plot_id <= 0 || crop_id <= 0) {

            return res.status(400).json({message: '잘못된 요청입니다.'});
        }
        try {
            db.exec('BEGIN IMMEDIATE');
            // 본인의 재배 중인 작물인지 확인
            const crop = db.prepare(`
                SELECT c.*
                FROM crops c
                JOIN inventory_items inv
                    ON inv.id = c.plot_inventory_id
                WHERE c.plot_inventory_id = ?
                    AND c.id = ?
                    AND inv.user_id = ?
            `).get(plot_id, crop_id, req.user.id);
            if (!crop) {
                db.exec('ROLLBACK');
                return res.status(404).json({message: '수확할 작물이 없습니다.'});
            }
            // 성장 완료 여부 확인
            if (Date.now() < crop.ready_at) {
                db.exec('ROLLBACK');
                return res.status(400).json({message: '아직 성장 중인 작물입니다.'});
            }
            // 수확한 작물의 수량 증가
            db.prepare(`
                INSERT INTO harvested_crops (
                    user_id,
                    seed_item_id,
                    quantity
                )
                VALUES (?, ?, 1)

                ON CONFLICT(user_id, seed_item_id)
                DO UPDATE SET quantity = quantity + 1
            `).run(req.user.id, crop.seed_item_id);
            // 재배 정보 삭제: 빈 밭으로 복원
            db.prepare(`
                DELETE FROM crops
                WHERE id = ?
            `).run(crop.id);
            db.exec('COMMIT');
            res.json({ message: '수확 완료! 작물 보관함을 확인하세요.' });

        } catch (error) {
            if (db.isTransaction) {
                db.exec('ROLLBACK');
            }

            console.error(error);

            res.status(500).json({message: '수확에 실패했습니다.'});
        }
    });

    // 수확 작물 및 현재 시세 조회
    app.get('/api/farm/market', requireAuth, (req, res) => {
        try {
            const now = Date.now();
            const products = db.prepare(`
                SELECT
                    items.id AS seed_item_id,
                    items.name,
                    items.sell_price,
                    COALESCE(h.quantity, 0) AS quantity
                FROM items
                LEFT JOIN harvested_crops h
                    ON h.seed_item_id = items.id
                    AND h.user_id = ?
                WHERE items.category = 'seed'
            `).all(req.user.id);

            const crops = products.map(item => ({
                ...item,
                name: item.name.replace(' 씨앗', ''),
                market_price: getMarketPrice(
                    item.seed_item_id,
                    item.sell_price,
                    now
                )
            }));
            res.json({
                crops,
                market_period: Math.floor(now / MARKET_INTERVAL),
                next_update:
                    (Math.floor(now / MARKET_INTERVAL) + 1)
                    * MARKET_INTERVAL
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({message: '시세 조회에 실패했습니다.'});
        }
    });

    // 수확 작물 판매
    app.post('/api/farm/sell', requireAuth, (req, res) => {
        const {
            seed_item_id,
            quantity,
            market_period
        } = req.body ?? {};

        if (!Number.isSafeInteger(seed_item_id) ||
            !Number.isSafeInteger(quantity) ||
            !Number.isSafeInteger(market_period) ||
            seed_item_id <= 0 || quantity <= 0) {

            return res.status(400).json({message: '잘못된 판매 요청입니다.'});
        }

        try {
            db.exec('BEGIN IMMEDIATE');
            const now = Date.now();
            // 확인한 시세와 실제 판매 시세가 다른 경우
            if (market_period !==
                Math.floor(now / MARKET_INTERVAL)) {
                db.exec('ROLLBACK');
                return res.status(409).json({message: '시세가 변경되었습니다. 다시 확인해주세요.'});
            }
            const crop = db.prepare(`
                SELECT h.quantity, items.sell_price
                FROM harvested_crops h
                JOIN items
                    ON items.id = h.seed_item_id
                WHERE h.user_id = ?
                    AND h.seed_item_id = ?
                    AND items.category = 'seed'
            `).get(req.user.id, seed_item_id);

            if (!crop || crop.quantity < quantity) {
                db.exec('ROLLBACK');
                return res.status(400).json({ message: '보유한 작물 수량이 부족합니다.' });
            }

            // 서버에서 실제 판매 가격 계산
            const price = getMarketPrice(
                seed_item_id,
                crop.sell_price,
                now
            );
            const total = price * quantity;

            // 작물 수량 차감
            db.prepare(`
                UPDATE harvested_crops
                SET quantity = quantity - ?
                WHERE user_id = ?
                    AND seed_item_id = ?
            `).run(quantity, req.user.id, seed_item_id);

            // 코인 지급
            db.prepare(`
                UPDATE users
                SET coins = coins + ?
                WHERE id = ?
            `).run(total, req.user.id);
            const user = db.prepare(`
                SELECT coins FROM users WHERE id = ?
            `).get(req.user.id);

            db.exec('COMMIT');
            res.json({
                message: `${quantity}개 판매 완료!`,
                price,
                earned: total,
                coins: user.coins
            });

        } catch (error) {
            if (db.isTransaction) {
                db.exec('ROLLBACK');
            }
            console.error(error);
            res.status(500).json({ message: '작물 판매에 실패했습니다.' });
        }
    });
}