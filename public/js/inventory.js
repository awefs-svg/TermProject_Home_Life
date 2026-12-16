// 보관함 관련 HTML 요소
const inventoryBtn = document.getElementById('inventoryBtn');
const inventoryModal = document.getElementById('inventoryModal');
const closeInventoryBtn = document.getElementById('closeInventoryBtn');
const inventoryItems = document.getElementById('inventoryItems');
const inventoryMessage = document.getElementById('inventoryMessage');
const inventoryCategories = document.getElementById('inventoryCategories');

// 구매한 아이템 목록 및 선택된 상태
let inventoryProducts = [];
let inventoryStatus = 'all';

// 사용자별 보관함 조회
async function loadInventoryItems(){
    try{
        const response = await fetch('/api/inventory', {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        const data = await response.json();

        if (!response.ok){
            throw new Error(data.message || '보관함 조회 실패');
        }
        inventoryProducts = data;
        renderInventoryItems();
    }catch(error){
        console.error('보관함 조회 오류:', error);
        inventoryMessage.textContent = error.message;
    }
}

// 동일 상품 중 보관 중인 아이템 조회
function getStoredItems(itemId) {
    return inventoryProducts.filter(item =>
        item.item_id === itemId && item.area === null);
}

// 보관함 아이템 출력
function renderInventoryItems(){
    inventoryItems.innerHTML = '';
    inventoryMessage.textContent = '';

    // 수확 작물 분류 선택 시 전용 화면 출력
    if (inventoryStatus === 'harvested'){
        loadHarvestedCrops();
        return;
    }
    // 일반 보관함에서는 시세 안내 숨김
    marketCountdown.hidden = true;

    // 동일 상품별로 아이템 묶기
    const groupedItems = new Map();

    // 선택된 상태에 따라 아이템 분류
    for (const item of inventoryProducts) {
        if (!groupedItems.has(item.item_id)) {
            groupedItems.set(item.item_id, []);
        }
        groupedItems.get(item.item_id).push(item);
    }

    for (const items of groupedItems.values()) {
        // 보관 및 설치 수량 구분
        const storedItems = items.filter(
            item => item.area === null);

        const placedItems = items.filter(
            item => item.area !== null);
        const storedCount = storedItems.length;
        const placedCount = placedItems.length;

        // 선택한 보관함 상태에 따라 표시
        if (inventoryStatus === 'stored' &&
            storedCount === 0) {
            continue;
        }
        if (inventoryStatus === 'placed' &&
            placedCount === 0) {
            continue;
        }

        const item = items[0];
        const design = isDesignItem(item);

        // 씨앗 여부 확인
        const isSeed = item.category === 'seed';

        // 상품 카드 생성
        const card = document.createElement('div');
        card.className = 'shop-card';

        // 상품 이미지
        const image = document.createElement('div');
        image.className = 'shop-item-image';

        if (item.image_path) {
            const img = document.createElement('img');
            img.src = item.image_path;
            img.alt = item.name;
            image.appendChild(img);
        } else {
            image.textContent =
                itemIcons[item.subcategory] || '📦';
        }

        // 상품 수량 표시
        const quantity = document.createElement('span');
        quantity.className = 'inventory-quantity';

        quantity.textContent = '× ' + (
            inventoryStatus === 'stored' ? storedCount :
            inventoryStatus === 'placed' ? placedCount :
            items.length
        );

        image.appendChild(quantity);

        // 상품 이름
        const name = document.createElement('h4');
        name.textContent = item.name;

        // 보관 및 설치 수량 표시
        const status = document.createElement('p');
        status.textContent = isSeed
            ? `보유 ${storedCount}개 ` 
            : `보관 ${storedCount}개 / 설치 ${placedCount}개`;
        card.append(image, name, status);

        if(!isSeed){
            // 설치 버튼
            const installBtn = document.createElement('button');
            installBtn.textContent = storedCount === 0
                ? '설치 완료' : design ? '적용하기' : '설치하기';
            installBtn.disabled =
                storedCount === 0 ||
                inventoryStatus === 'placed' ||
                (!design && getItemArea(item) === null);

            installBtn.addEventListener('click', () => {
                if (isManaging || isPlacing) {
                    return;
                }
                // 현재 보관 중인 첫 번째 아이템
                const target = getStoredItems(item.item_id)[0];

                if (!target) {
                    return;
                }
                cancelPlacement();

                if (design) {
                    applyDesign(target);
                } 
                else {
                    selectFurniture(target);
                }
            });
            card.appendChild(installBtn);
        } 
        else{
            // 씨앗 사용 방법 안내
            const guide = document.createElement('p');
            guide.className = 'seed-guide';
            guide.textContent = '빈 밭을 클릭하여 심을 수 있어요.';

            card.appendChild(guide);

        }
        // 판매 버튼
        const sellBtn = document.createElement('button');
        sellBtn.className = 'sell-btn';
        const price = Math.floor(item.buy_price / 2);
        sellBtn.textContent = `1개 판매하기 (${price} G)`;

        // 보관 중인 상품만 보관함에서 판매
        sellBtn.disabled = storedCount === 0 ||
            inventoryStatus === 'placed';
        sellBtn.addEventListener('click', () => {
            if (isManaging || isPlacing) {
                return;
            }
            const target = getStoredItems(item.item_id)[0];
            if (!target) {
                return;
            }
            cancelPlacement();
            sellInventoryItem(target);
        });
        card.appendChild(sellBtn);
        inventoryItems.appendChild(card);
    }

    // 표시할 상품이 없는 경우
    if (inventoryItems.children.length === 0) {
        inventoryMessage.textContent =
            '해당 아이템이 없습니다.';
    }
}

// 보관함 열기
inventoryBtn.addEventListener('click', async () => {
    if (isPlacing || isManaging) {
        return;
    }
    // 진행 중인 설치 및 이동 취소
    cancelPlacement();

    inventoryStatus = 'all';
    inventoryItems.innerHTML = '';
    inventoryMessage.textContent = '';
    // 전체 카테고리를 기본으로 선택
    inventoryCategories.querySelectorAll('button').forEach(button => {
        button.classList.toggle(
            'active',
            button.dataset.status === 'all'
        );
    });
    inventoryModal.showModal();
    await loadInventoryItems();
});

// 보관함 닫기
closeInventoryBtn.addEventListener('click', () => {
    // 작물 판매 중에는 닫기 제한
    if (isSellingCrop){
        return;
    }
    inventoryModal.close();
});

// 보관함 상태별 분류
inventoryCategories.addEventListener('click', event => {
    // 작물 판매 중에는 분류 변경 제한
    if (isSellingCrop || isManaging || isFarming){
        return;
    }
    
    const button = event.target.closest('button');
    if (!button) {
        return;
    }
    inventoryStatus = button.dataset.status;
    inventoryCategories.querySelectorAll('button').forEach(btn => {
        btn.classList.toggle('active', btn === button);
    });
    renderInventoryItems();
});