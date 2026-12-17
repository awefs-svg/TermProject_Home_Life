import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// DB 파일 위치
const dbPath = process.env.DB_PATH ||
    fileURLToPath(
        new URL('../data/game.sqlite', import.meta.url)
    );

// 데이터베이스 연결
export function openDb() {
    //data 폴더가 없으면 생성
    mkdirSync(dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath); // SQLite 연결 기능

    // 외래키 검사 활성화
    db.exec('PRAGMA foreign_keys = ON;');
    // 테이블 생성
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            nickname TEXT,
            character_type TEXT,
            coins INTEGER NOT NULL DEFAULT 200
                CHECK (coins >= 0) 
        );
        CREATE TABLE IF NOT EXISTS items (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            subcategory TEXT,
            buy_price INTEGER NOT NULL 
                CHECK (buy_price >= 0),
            width INTEGER,
            height INTEGER,
            image_path TEXT,
            sell_price INTEGER CHECK (sell_price >= 0),
            grow_minutes INTEGER CHECK (grow_minutes >= 0)
        );
        CREATE TABLE IF NOT EXISTS inventory_items (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        item_id INTEGER NOT NULL,
        FOREIGN KEY (user_id)
            REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (item_id)
            REFERENCES items(id)
        );
        CREATE TABLE IF NOT EXISTS item_placements(
        id INTEGER PRIMARY KEY,
        inventory_item_id INTEGER NOT NULL UNIQUE,
        area TEXT NOT NULL
            CHECK (area IN ('inside', 'wall', 'garden')),
        grid_x INTEGER NOT NULL CHECK (grid_x >= 0),
        grid_y INTEGER NOT NULL CHECK (grid_y >= 0),
        rotated INTEGER NOT NULL DEFAULT 0
            CHECK (rotated IN (0, 1)),
        FOREIGN KEY (inventory_item_id)
            REFERENCES inventory_items(id) ON DELETE CASCADE
        );
    `);

    // 기존 items 테이블에 필요한 컬럼 추가
    const columns = db.prepare("PRAGMA table_info(items)").all();
    if (!columns.some(column => column.name === 'sell_price')) {
        db.exec("ALTER TABLE items ADD COLUMN sell_price INTEGER CHECK (sell_price >= 0)");
    }
    if (!columns.some(column => column.name === 'grow_minutes')) {
        db.exec("ALTER TABLE items ADD COLUMN grow_minutes INTEGER CHECK (grow_minutes >= 0)");
    }

    // 기존 users 테이블의 컬럼 확인
    const userColumns = db.prepare("PRAGMA table_info(users)").all();

    // 닉네임 컬럼 추가
    if (!userColumns.some(column => column.name === 'nickname')) {
        db.exec("ALTER TABLE users ADD COLUMN nickname TEXT");
    }

    // 캐릭터 컬럼 추가
    if (!userColumns.some(column => column.name === 'character_type')) {
        db.exec("ALTER TABLE users ADD COLUMN character_type TEXT");
    }

    // 농사 시스템 관련 테이블
    db.exec(`
        CREATE TABLE IF NOT EXISTS crops (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            plot_inventory_id INTEGER NOT NULL UNIQUE,
            seed_item_id INTEGER NOT NULL,
            planted_at INTEGER NOT NULL,
            ready_at INTEGER NOT NULL
                CHECK (ready_at >= planted_at),
            FOREIGN KEY (plot_inventory_id)
                REFERENCES inventory_items(id)
                ON DELETE CASCADE,
            FOREIGN KEY (seed_item_id)
                REFERENCES items(id)
        );
        CREATE TABLE IF NOT EXISTS harvested_crops (
            user_id INTEGER NOT NULL,
            seed_item_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 0
                CHECK (quantity >= 0),
            PRIMARY KEY (user_id, seed_item_id),
            FOREIGN KEY (user_id)
                REFERENCES users(id)
                ON DELETE CASCADE,
            FOREIGN KEY (seed_item_id)
                REFERENCES items(id)
        );
    `);
    return db;
}