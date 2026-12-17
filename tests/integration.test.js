
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';

// 테스트 전용 환경
const testDir = mkdtempSync(join(tmpdir(), 'home-life-'));
const dbPath = join(testDir, 'test.sqlite');
const baseURL = 'http://127.0.0.1:3001';

const env = {
    ...process.env,
    DB_PATH: dbPath,
    PORT: '3001',
    JWT_SECRET: randomBytes(48).toString('hex')
};

let server;
let db;

// 공통 API 요청 함수
async function request(method, path, token, body) {
    const headers = {
        'Content-Type': 'application/json'
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(baseURL + path, {
        method,
        headers,
        body: body === undefined
            ? undefined
            : JSON.stringify(body),
        signal: AbortSignal.timeout(5000)
    });

    return {
        status: response.status,
        data: await response.json()
    };
}

// 테스트 사용자 생성
async function createUser() {
    const username = 't' + randomBytes(6).toString('hex');
    const password = 'TestPassword123!';

    const result = await request(
        'POST', '/api/signup', null,
        { username, password }
    );

    assert.equal(result.status, 201);

    return {
        username,
        password,
        id: result.data.user.id,
        token: result.data.accessToken,
        coins: result.data.user.coins
    };
}

// 상품 구매
async function buy(user, itemId) {
    const result = await request(
        'POST', '/api/shop/buy', user.token,
        { itemId }
    );

    assert.equal(result.status, 201);

    return result.data.inventory_id;
}

// 가구 배치 요청
async function place(
    user, id, x = 0, y = 0,
    area = 'inside', rotated = 0,
    method = 'POST'
) {
    return request(
        method, '/api/inventory/place', user.token,
        {
            inventory_id: id,
            area,
            grid_x: x,
            grid_y: y,
            rotated
        }
    );
}

// 사용자 골드 조회
async function getCoins(user) {
    const result = await request(
        'GET', '/api/me', user.token
    );

    assert.equal(result.status, 200);

    return result.data.coins;
}

// 보관함 조회
async function getInventory(user) {
    const result = await request(
        'GET', '/api/inventory', user.token
    );

    assert.equal(result.status, 200);

    return result.data;
}

// 테스트 실행 전 환경 준비
before(async () => {
    // 기존 상품 초기화 코드 재사용
    execFileSync(
        process.execPath,
        ['scripts/init-db.js'],
        { env, stdio: 'pipe' }
    );

    db = new DatabaseSync(dbPath);

    server = spawn(
        process.execPath,
        ['src/server.js'],
        { env, stdio: 'ignore' }
    );

    // 서버 실행 완료 대기
    for (let i = 0; i < 100; i++) {
        if (server.exitCode !== null) {
            throw new Error('테스트 서버 실행 실패');
        }

        try {
            const response = await fetch(
                baseURL + '/api/items',
                { signal: AbortSignal.timeout(1000) }
            );

            if (response.ok) {
                // 실제 테스트 서버인지 JWT로 확인
                const probe = await createUser();

                jwt.verify(probe.token, env.JWT_SECRET, {
                    algorithms: ['HS256'],
                    issuer: 'home-life',
                    audience: 'home-life-web'
                });

                return;
            }
        } catch (error) {
            if (error.name === 'JsonWebTokenError') {
                throw new Error('테스트 서버 포트 충돌');
            }
        }

        await new Promise(resolve =>
            setTimeout(resolve, 100)
        );
    }

    throw new Error('테스트 서버 연결 실패');
});

// 테스트 종료 후 임시 데이터 정리
after(async () => {
    if (server && server.exitCode === null &&
        server.signalCode === null) {
        const exited = once(server, 'exit');
        server.kill();
        await exited;
    }

    if (db) db.close();

    rmSync(testDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100
    });
});


// ========================================
// 1. 회원가입 및 인증
// ========================================

test('상품 84개 정상 등록', async () => {
    const result = await request('GET', '/api/items');

    assert.equal(result.status, 200);
    assert.equal(result.data.length, 84);
});

test('회원가입 및 초기 200G 지급', async () => {
    const user = await createUser();

    assert.equal(user.coins, 200);
    assert.ok(user.token);
    assert.equal(await getCoins(user), 200);
});

test('비밀번호 평문 저장 방지', async () => {
    const user = await createUser();

    const saved = db.prepare(
        'SELECT password_hash FROM users WHERE id = ?'
    ).get(user.id);

    assert.notEqual(saved.password_hash, user.password);
    assert.match(
        saved.password_hash,
        /^[0-9a-f]{32}:[0-9a-f]{128}$/
    );
});

test('중복 아이디 회원가입 차단', async () => {
    const user = await createUser();

    const result = await request(
        'POST', '/api/signup', null,
        {
            username: user.username,
            password: user.password
        }
    );

    assert.equal(result.status, 409);
});

test('잘못된 회원가입 입력값 차단', async () => {
    const result = await request(
        'POST', '/api/signup', null,
        { username: 'a', password: '123' }
    );

    assert.equal(result.status, 400);
});

test('정상 로그인 및 JWT 발급', async () => {
    const user = await createUser();

    const result = await request(
        'POST', '/api/login', null,
        {
            username: user.username,
            password: user.password
        }
    );

    assert.equal(result.status, 200);
    assert.ok(result.data.accessToken);
    assert.equal(result.data.user.id, user.id);
});

test('잘못된 비밀번호 로그인 차단', async () => {
    const user = await createUser();

    const result = await request(
        'POST', '/api/login', null,
        {
            username: user.username,
            password: 'WrongPassword!'
        }
    );

    assert.equal(result.status, 401);
});

test('JWT 없는 API 접근 차단', async () => {
    const result = await request('GET', '/api/me');

    assert.equal(result.status, 401);
});

test('잘못된 JWT 접근 차단', async () => {
    const result = await request(
        'GET', '/api/me', 'invalid-token'
    );

    assert.equal(result.status, 401);
});

test('만료된 JWT 접근 차단', async () => {
    const user = await createUser();

    const token = jwt.sign({}, env.JWT_SECRET, {
        algorithm: 'HS256',
        subject: String(user.id),
        issuer: 'home-life',
        audience: 'home-life-web',
        expiresIn: -1
    });

    const result = await request(
        'GET', '/api/me', token
    );

    assert.equal(result.status, 401);
});


// ========================================
// 2. 상점 및 골드 관리
// ========================================

test('상품 구매 및 골드 차감', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(await getCoins(user), 150);

    const inventory = await getInventory(user);

    assert.equal(inventory.length, 1);
    assert.equal(inventory[0].inventory_id, id);
    assert.equal(inventory[0].item_id, 1);
});

test('동일 상품 여러 개 구매', async () => {
    const user = await createUser();

    const first = await buy(user, 1);
    const second = await buy(user, 1);

    assert.notEqual(first, second);
    assert.equal(await getCoins(user), 100);
    assert.equal((await getInventory(user)).length, 2);
});

test('존재하지 않는 상품 구매 차단', async () => {
    const user = await createUser();

    const result = await request(
        'POST', '/api/shop/buy', user.token,
        { itemId: 99999 }
    );

    assert.equal(result.status, 400);
    assert.equal(await getCoins(user), 200);
    assert.equal((await getInventory(user)).length, 0);
});

test('골드 부족 시 구매 차단 및 데이터 유지', async () => {
    const user = await createUser();

    await buy(user, 9); // 150G

    const result = await request(
        'POST', '/api/shop/buy', user.token,
        { itemId: 9 }
    );

    assert.equal(result.status, 400);
    assert.equal(await getCoins(user), 50);
    assert.equal((await getInventory(user)).length, 1);
});

test('동시 구매 요청으로 인한 골드 초과 사용 방지', async () => {
    const user = await createUser();

    const results = await Promise.all([
        request(
            'POST', '/api/shop/buy', user.token,
            { itemId: 9 }
        ),
        request(
            'POST', '/api/shop/buy', user.token,
            { itemId: 9 }
        )
    ]);

    assert.deepEqual(
        results.map(r => r.status).sort(),
        [201, 400]
    );

    assert.equal(await getCoins(user), 50);
    assert.equal((await getInventory(user)).length, 1);
});

test('구매 트랜잭션 중 DB 오류 발생 시 롤백', async () => {
    const user = await createUser();

    // 테스트 DB에만 강제 오류 발생 조건 추가
    db.exec(`
        CREATE TRIGGER test_purchase_failure
        BEFORE INSERT ON inventory_items
        WHEN NEW.user_id = ${user.id}
        BEGIN
            SELECT RAISE(ABORT, 'Test failure');
        END;
    `);

    try {
        const result = await request(
            'POST', '/api/shop/buy', user.token,
            { itemId: 1 }
        );

        assert.equal(result.status, 500);
        assert.equal(await getCoins(user), 200);
        assert.equal(
            (await getInventory(user)).length, 0
        );
    } finally {
        db.exec('DROP TRIGGER test_purchase_failure');
    }
});

test('아이템 판매 및 구매가의 50% 지급', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    const result = await request(
        'POST', '/api/inventory/sell', user.token,
        { inventory_id: id }
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.sell_price, 25);
    assert.equal(await getCoins(user), 175);
    assert.equal((await getInventory(user)).length, 0);
});

test('동일 아이템 중복 판매 차단', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    const results = await Promise.all([
        request(
            'POST', '/api/inventory/sell', user.token,
            { inventory_id: id }
        ),
        request(
            'POST', '/api/inventory/sell', user.token,
            { inventory_id: id }
        )
    ]);

    assert.deepEqual(
        results.map(r => r.status).sort(),
        [200, 404]
    );

    assert.equal(await getCoins(user), 175);
});


// ========================================
// 3. 가구 배치 및 소유권
// ========================================

test('가구 설치 및 배치 정보 저장', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    const result = await place(user, id, 2, 3);

    assert.equal(result.status, 201);

    const item = (await getInventory(user))[0];

    assert.equal(item.area, 'inside');
    assert.equal(item.grid_x, 2);
    assert.equal(item.grid_y, 3);
});

test('가구 위치 충돌 차단', async () => {
    const user = await createUser();
    const first = await buy(user, 1);
    const second = await buy(user, 1);

    assert.equal(
        (await place(user, first)).status, 201
    );

    assert.equal(
        (await place(user, second, 1, 0)).status, 409
    );

    const item = (await getInventory(user))
        .find(i => i.inventory_id === second);

    assert.equal(item.area, null);
});

test('격자 범위 초과 배치 차단', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id, 7, 0)).status, 400
    );

    assert.equal(
        (await place(user, id, -1, 0)).status, 400
    );
});

test('동일 가구 중복 설치 차단', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id)).status, 201
    );

    assert.equal(
        (await place(user, id, 3, 3)).status, 409
    );
});

test('실내 가구의 마당 배치 차단', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id, 0, 0, 'garden')).status,
        400
    );
});

test('가구 이동 및 회전 정보 저장', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id)).status, 201
    );

    const result = await place(
        user, id, 7, 4, 'inside', 1, 'PUT'
    );

    assert.equal(result.status, 200);

    const item = (await getInventory(user))[0];

    assert.equal(item.grid_x, 7);
    assert.equal(item.grid_y, 4);
    assert.equal(item.rotated, 1);
});

test('가구 회수 및 재설치', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id)).status, 201
    );

    const result = await request(
        'DELETE', `/api/inventory/place/${id}`,
        user.token
    );

    assert.equal(result.status, 200);
    assert.equal(
        (await getInventory(user))[0].area, null
    );

    assert.equal(
        (await place(user, id, 3, 3)).status, 201
    );
});

test('설치된 가구 판매 시 배치 정보도 삭제', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id)).status, 201
    );

    const result = await request(
        'POST', '/api/inventory/sell', user.token,
        { inventory_id: id }
    );

    assert.equal(result.status, 200);

    const saved = db.prepare(`
        SELECT * FROM item_placements
        WHERE inventory_item_id = ?
    `).get(id);

    assert.equal(saved, undefined);
    assert.equal((await getInventory(user)).length, 0);
});

test('다른 사용자 아이템 설치 및 판매 차단', async () => {
    const owner = await createUser();
    const other = await createUser();
    const id = await buy(owner, 1);

    assert.equal(
        (await place(other, id)).status, 404
    );

    const result = await request(
        'POST', '/api/inventory/sell', other.token,
        { inventory_id: id }
    );

    assert.equal(result.status, 404);
    assert.equal(await getCoins(other), 200);
    assert.equal((await getInventory(owner)).length, 1);
});

test('다른 사용자 가구 이동 및 회수 차단', async () => {
    const owner = await createUser();
    const other = await createUser();
    const id = await buy(owner, 1);

    assert.equal(
        (await place(owner, id)).status, 201
    );

    assert.equal(
        (await place(
            other, id, 3, 3, 'inside', 0, 'PUT'
        )).status, 404
    );

    const result = await request(
        'DELETE', `/api/inventory/place/${id}`,
        other.token
    );

    assert.equal(result.status, 404);

    const item = (await getInventory(owner))[0];

    assert.equal(item.grid_x, 0);
    assert.equal(item.grid_y, 0);
});

test('사용자별 보관함 및 배치 데이터 분리', async () => {
    const first = await createUser();
    const second = await createUser();

    const firstId = await buy(first, 1);
    const secondId = await buy(second, 1);

    assert.equal(
        (await place(first, firstId)).status, 201
    );

    assert.equal(
        (await place(second, secondId)).status, 201
    );

    assert.equal(
        (await getInventory(first))[0].inventory_id,
        firstId
    );

    assert.equal(
        (await getInventory(second))[0].inventory_id,
        secondId
    );
});

test('벽지 교체 시 기존 벽지 자동 회수', async () => {
    const user = await createUser();
    const first = await buy(user, 56);
    const second = await buy(user, 57);

    for (const id of [first, second]) {
        const result = await request(
            'POST', '/api/inventory/design', user.token,
            { inventory_id: id }
        );

        assert.equal(result.status, 200);
    }

    const inventory = await getInventory(user);

    assert.equal(
        inventory.find(i => i.inventory_id === first).area,
        null
    );

    assert.equal(
        inventory.find(i => i.inventory_id === second).area,
        'wall'
    );
});

test('바닥 디자인 정상 적용', async () => {
    const user = await createUser();
    const id = await buy(user, 59);

    const result = await request(
        'POST', '/api/inventory/design', user.token,
        { inventory_id: id }
    );

    assert.equal(result.status, 200);
    assert.equal(
        (await getInventory(user))[0].area, 'inside'
    );
});

test('일반 가구의 디자인 적용 요청 차단', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    const result = await request(
        'POST', '/api/inventory/design', user.token,
        { inventory_id: id }
    );

    assert.equal(result.status, 400);
});


// ========================================
// 4. 농사 및 작물 시장
// ========================================

// 농사 테스트 환경 준비
async function prepareFarm() {
    const user = await createUser();
    const plotId = await buy(user, 72);
    const seedId = await buy(user, 65);

    assert.equal(
        (await place(
            user, plotId, 0, 0, 'garden'
        )).status, 201
    );

    const result = await request(
        'POST', '/api/farm/plant', user.token,
        { plot_id: plotId, seed_id: seedId }
    );

    assert.equal(result.status, 201);

    const crops = await request(
        'GET', '/api/farm/crops', user.token
    );

    assert.equal(crops.status, 200);
    assert.equal(crops.data.length, 1);

    return {
        user,
        plotId,
        seedId,
        cropId: crops.data[0].id
    };
}

// 테스트 DB에서만 성장 완료 상태 생성
function finishGrowth(cropId) {
    const now = Date.now();

    db.prepare(`
        UPDATE crops
        SET planted_at = ?, ready_at = ?
        WHERE id = ?
    `).run(now - 120000, now - 60000, cropId);
}

// 수확 요청
async function harvest(farm) {
    return request(
        'POST', '/api/farm/harvest', farm.user.token,
        {
            plot_id: farm.plotId,
            crop_id: farm.cropId
        }
    );
}

test('씨앗 심기 및 보관함 씨앗 소모', async () => {
    const farm = await prepareFarm();
    const inventory = await getInventory(farm.user);

    assert.equal(
        inventory.some(i => i.inventory_id === farm.seedId),
        false
    );

    const crop = db.prepare(
        'SELECT * FROM crops WHERE id = ?'
    ).get(farm.cropId);

    assert.equal(
        crop.ready_at - crop.planted_at, 60000
    );
});

test('동일 밭 중복 재배 차단', async () => {
    const farm = await prepareFarm();
    const seedId = await buy(farm.user, 65);

    const result = await request(
        'POST', '/api/farm/plant', farm.user.token,
        {
            plot_id: farm.plotId,
            seed_id: seedId
        }
    );

    assert.equal(result.status, 409);

    assert.ok(
        (await getInventory(farm.user))
            .some(i => i.inventory_id === seedId)
    );
});

test('성장 완료 전 수확 차단', async () => {
    const farm = await prepareFarm();

    assert.equal((await harvest(farm)).status, 400);

    assert.ok(
        db.prepare(
            'SELECT id FROM crops WHERE id = ?'
        ).get(farm.cropId)
    );
});

test('재배 중인 밭 이동 및 회수·판매 차단', async () => {
    const farm = await prepareFarm();

    assert.equal(
        (await place(
            farm.user, farm.plotId,
            2, 2, 'garden', 0, 'PUT'
        )).status, 409
    );

    const recall = await request(
        'DELETE',
        `/api/inventory/place/${farm.plotId}`,
        farm.user.token
    );

    assert.equal(recall.status, 409);

    const sell = await request(
        'POST', '/api/inventory/sell', farm.user.token,
        { inventory_id: farm.plotId }
    );

    assert.equal(sell.status, 409);
});

test('다른 사용자 작물 수확 차단', async () => {
    const farm = await prepareFarm();
    const other = await createUser();

    finishGrowth(farm.cropId);

    const result = await request(
        'POST', '/api/farm/harvest', other.token,
        {
            plot_id: farm.plotId,
            crop_id: farm.cropId
        }
    );

    assert.equal(result.status, 404);
});

test('성장 완료 후 수확 및 밭 초기화', async () => {
    const farm = await prepareFarm();

    finishGrowth(farm.cropId);

    assert.equal((await harvest(farm)).status, 200);

    const crop = db.prepare(
        'SELECT id FROM crops WHERE id = ?'
    ).get(farm.cropId);

    assert.equal(crop, undefined);

    const saved = db.prepare(`
        SELECT quantity FROM harvested_crops
        WHERE user_id = ? AND seed_item_id = 65
    `).get(farm.user.id);

    assert.equal(saved.quantity, 1);
});

test('동일 작물 중복 수확 차단', async () => {
    const farm = await prepareFarm();

    finishGrowth(farm.cropId);

    const results = await Promise.all([
        harvest(farm),
        harvest(farm)
    ]);

    assert.deepEqual(
        results.map(r => r.status).sort(),
        [200, 404]
    );

    const saved = db.prepare(`
        SELECT quantity FROM harvested_crops
        WHERE user_id = ? AND seed_item_id = 65
    `).get(farm.user.id);

    assert.equal(saved.quantity, 1);
});

test('작물 시장 가격 범위 및 갱신 주기 검증', async () => {
    const user = await createUser();

    const result = await request(
        'GET', '/api/farm/market', user.token
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.crops.length, 7);

    for (const crop of result.data.crops) {
        assert.ok(
            crop.market_price >=
            Math.round(crop.sell_price * 0.5)
        );

        assert.ok(
            crop.market_price <=
            Math.round(crop.sell_price * 2.5)
        );
    }

    assert.equal(
        result.data.next_update,
        (result.data.market_period + 1) * 300000
    );
});

test('이전 시장 시세로 작물 판매 차단', async () => {
    const farm = await prepareFarm();

    finishGrowth(farm.cropId);
    assert.equal((await harvest(farm)).status, 200);

    const result = await request(
        'POST', '/api/farm/sell', farm.user.token,
        {
            seed_item_id: 65,
            quantity: 1,
            market_period: Math.floor(
                Date.now() / 300000
            ) - 1
        }
    );

    assert.equal(result.status, 409);
    assert.equal(await getCoins(farm.user), 165);
});

test('보유량 초과 작물 판매 차단', async () => {
    const farm = await prepareFarm();

    finishGrowth(farm.cropId);
    assert.equal((await harvest(farm)).status, 200);

    const result = await request(
        'POST', '/api/farm/sell', farm.user.token,
        {
            seed_item_id: 65,
            quantity: 2,
            market_period: Math.floor(
                Date.now() / 300000
            )
        }
    );

    assert.equal(result.status, 400);
    assert.equal(await getCoins(farm.user), 165);
});

test('수확물 판매 및 골드 지급', async () => {
    const farm = await prepareFarm();

    finishGrowth(farm.cropId);
    assert.equal((await harvest(farm)).status, 200);

    const market = await request(
        'GET', '/api/farm/market', farm.user.token
    );

    const carrot = market.data.crops.find(
        crop => crop.seed_item_id === 65
    );

    const result = await request(
        'POST', '/api/farm/sell', farm.user.token,
        {
            seed_item_id: 65,
            quantity: 1,
            market_period: market.data.market_period
        }
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.earned, carrot.market_price);

    assert.equal(
        await getCoins(farm.user),
        165 + carrot.market_price
    );

    const saved = db.prepare(`
        SELECT quantity FROM harvested_crops
        WHERE user_id = ? AND seed_item_id = 65
    `).get(farm.user.id);

    assert.equal(saved.quantity, 0);
});


// ========================================
// 5. 프로필 및 데이터 유지
// ========================================

test('최초 프로필 설정 무료', async () => {
    const user = await createUser();

    const result = await request(
        'PUT', '/api/me/profile', user.token,
        {
            nickname: '테스트',
            character_type: 'female_1'
        }
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.change_cost, 0);
    assert.equal(result.data.user.coins, 200);
    assert.equal(result.data.user.gender, '여성');
});

test('잘못된 캐릭터 선택 차단', async () => {
    const user = await createUser();

    const result = await request(
        'PUT', '/api/me/profile', user.token,
        {
            nickname: '테스트',
            character_type: 'invalid'
        }
    );

    assert.equal(result.status, 400);
});

test('프로필 변경 비용 부족 시 변경 차단', async () => {
    const user = await createUser();

    const setup = await request(
        'PUT', '/api/me/profile', user.token,
        {
            nickname: '테스트',
            character_type: 'female_1'
        }
    );

    assert.equal(setup.status, 200);

    const result = await request(
        'PUT', '/api/me/profile', user.token,
        {
            nickname: '변경이름',
            character_type: 'female_1'
        }
    );

    assert.equal(result.status, 400);
    assert.equal(await getCoins(user), 200);

    const me = await request(
        'GET', '/api/me', user.token
    );

    assert.equal(me.data.nickname, '테스트');
});

test('닉네임과 캐릭터 동시 변경 시 10000G 차감', async () => {
    const user = await createUser();

    const setup = await request(
        'PUT', '/api/me/profile', user.token,
        {
            nickname: '테스트',
            character_type: 'female_1'
        }
    );

    assert.equal(setup.status, 200);

    // 테스트 전용 DB에만 골드 지급
    db.prepare(`
        UPDATE users SET coins = 12000
        WHERE id = ?
    `).run(user.id);

    const result = await request(
        'PUT', '/api/me/profile', user.token,
        {
            nickname: '변경이름',
            character_type: 'male_1'
        }
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.change_cost, 10000);
    assert.equal(result.data.user.coins, 2000);
    assert.equal(result.data.user.gender, '남성');
});

test('동일 프로필 저장 시 골드 차감 없음', async () => {
    const user = await createUser();

    const profile = {
        nickname: '테스트',
        character_type: 'female_1'
    };

    for (let i = 0; i < 2; i++) {
        const result = await request(
            'PUT', '/api/me/profile',
            user.token, profile
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.change_cost, 0);
    }

    assert.equal(await getCoins(user), 200);
});

test('재로그인 후 골드 및 가구 배치 유지', async () => {
    const user = await createUser();
    const id = await buy(user, 1);

    assert.equal(
        (await place(user, id, 3, 2)).status, 201
    );

    const login = await request(
        'POST', '/api/login', null,
        {
            username: user.username,
            password: user.password
        }
    );

    assert.equal(login.status, 200);
    assert.equal(login.data.user.coins, 150);

    const inventory = await getInventory({
        token: login.data.accessToken
    });

    assert.equal(inventory[0].inventory_id, id);
    assert.equal(inventory[0].grid_x, 3);
    assert.equal(inventory[0].grid_y, 2);
});
