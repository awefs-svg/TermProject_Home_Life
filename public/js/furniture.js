// 가구 관리 기능
const furnitureModal = document.getElementById('furnitureModal');
const furnitureName = document.getElementById('furnitureName');
const furnitureImage = document.getElementById('furnitureImage');
const furnitureMessage = document.getElementById('furnitureMessage');

const closeFurnitureBtn = document.getElementById('closeFurnitureBtn');
const moveFurnitureBtn = document.getElementById('moveFurnitureBtn');
const storeFurnitureBtn = document.getElementById('storeFurnitureBtn');
const sellFurnitureBtn = document.getElementById('sellFurnitureBtn');

let managedFurniture = null;
let movingFurniture = null;
let isManaging = false;

// 설치된 가구 관리 화면 열기
function openFurnitureManager(item){
    if (selectedFurniture !== null || isPlacing || isManaging){
        return;
    }
    managedFurniture = item;
    furnitureName.textContent = item.name;
    furnitureMessage.textContent = '';
    furnitureImage.innerHTML = '';

    if (item.image_path){
        const img = document.createElement('img');
        img.src = item.image_path;
        img.alt = item.name;
        furnitureImage.appendChild(img);
    }else{
        furnitureImage.textContent =
            itemIcons[item.subcategory] || '📦';
    }
    const price = Math.floor(item.buy_price / 2);
    sellFurnitureBtn.textContent =
        `판매하기 (${price} G)`;
    // 벽지 및 바닥은 위치 변경 불가능
    moveFurnitureBtn.hidden = isDesignItem(item);
    furnitureModal.showModal();
}

// 벽지 및 바닥 디자인 출력
function renderRoomDesign(){
    const designColors = {
        56: '#f4e5d5',
        57: '#d5e5ce',
        58: '#d5e0ed',

        59: '#e1c29b',
        60: '#b48d68',
        61: '#80604c',
        62: '#eee9e2',
        63: '#bfc4c7',
        64: '#d7c5bd'
    };

    // 기존 디자인 초기화
    wallGrid.style.backgroundColor = '';
    houseGrid.style.backgroundColor = '';
    wallGrid.style.backgroundImage = '';
    houseGrid.style.backgroundImage = '';

    for (const item of inventoryProducts){
        if (!isDesignItem(item) || item.area === null){
            continue;
        }
        const grid = placementAreas[item.area];
        if (!grid){
            continue;
        }

        // 상품별 배경색 적용
        grid.element.style.backgroundColor =
            designColors[item.item_id] || '#eeeeee';

        // 실제 디자인 이미지가 등록된 경우
        if (item.image_path){
            grid.element.style.backgroundImage =
                `url("${item.image_path}")`;
        }
    }
}

// 현재 보관함 정보를 기준으로 집 내부 다시 출력
function redrawPlacedFurniture(excludedId = null){
    // 벽지 및 바닥 다지안 복원
    renderRoomDesign();

    // 모든 배치 영역 초기화
    for (const grid of Object.values(placementAreas)){
        grid.element.querySelectorAll('.placed-furniture')
            .forEach(furniture => furniture.remove());
        grid.occupiedCells.length = 0;
    }
    // 모든 배치 영역의 아이템 복원
    for (const item of inventoryProducts){
        if (isDesignItem(item)){
            continue;
        }
        if (placementAreas[item.area] &&
            item.inventory_id !== excludedId){
            renderPlacedFurniture(item);
        }
    }
}

// 가구 위치 변경 시작
function startMovingFurniture(item){
    // 기존 설치 영역 확인
    if(!placementAreas[item.area]){
        return;
    }
    selectedArea = item.area;
    movingFurniture = item;

    // 이동할 가구만 화면 및 충돌 검사에서 제외
    redrawPlacedFurniture(item.inventory_id);
    selectedFurniture = {
        inventory_id: item.inventory_id,
        name: item.name,
        emoji: itemIcons[item.subcategory] || '📦',
        image_path: item.image_path,
        width: item.width,
        height: item.height
    };

    rotated = Boolean(item.rotated);
    hoverCell = null;
    preview.style.display = 'none';

    furnitureModal.close();
    if (selectedArea === 'garden'){
        showOutside();
    }
    else{
        showInside();
    }
    rotateFurnitureBtn.hidden = false;
    cancelPlacementBtn.hidden = false;

    placementMessage.hidden = false;
    placementMessage.textContent = item.name + '의 새로운 위치를 선택하세요.';
}

// 가구 및 디자인 회수
async function storeFurniture(item){
    if (isManaging) {
        return;
    }
    // 게임 자체 확인 모달
    if (!await showConfirm(
        '가구 회수',
        `${item.name}을(를) 보관함으로 회수하시겠습니까?\n회수한 가구는 다시 설치할 수 있습니다.`,
        '회수하기'
    )){
        return;
    }
    isManaging = true;
    try{
        const response = await fetch(
            `/api/inventory/place/${item.inventory_id}`,
            {
                method: 'DELETE',
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );
        const data = await response.json();
        if (!response.ok){
            throw new Error(data.message);
        }
        await loadPlacedFurniture();

        // 가구 관리 모달에서 회수한 경우
        if(furnitureModal.open){
            furnitureModal.close();
        }
        // 보관함에서 회수한 경우
        if (inventoryModal.open){
            renderInventoryItems();
            inventoryMessage.textContent = data.message;
        }
    }catch(error){
        furnitureMessage.textContent = error.message;
    }finally{
        isManaging = false;
    }
}

// 아이템 판매
async function sellInventoryItem(item){
    if (isManaging || isPlacing) return;
    const price = Math.floor(item.buy_price / 2);
    // 게임 자체 판매 확인 모달
    if (!await showConfirm(
        '아이템 판매',
        `${item.name}을(를) ${price} G에 판매하시겠습니까?\n판매한 아이템은 복구할 수 없습니다.`,
        '판매하기',
        true
    )){
        return;
    }

    isManaging = true;
    try{
        const response = await fetch('/api/inventory/sell', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`
            },
            body: JSON.stringify({
                inventory_id: item.inventory_id
            })
        });
        const data = await response.json();
        if (!response.ok){
            throw new Error(data.message);
        }

        // 서버에 저장된 상태 갱신
        await loadUser();
        await loadPlacedFurniture();
        if (furnitureModal.open){
            furnitureModal.close();
        }
        if (inventoryModal.open){
            renderInventoryItems();
            inventoryMessage.textContent = data.message;
        }
    }catch(error){
        if (furnitureModal.open){
            furnitureMessage.textContent = error.message;
        }else{
            inventoryMessage.textContent = error.message;
        }
    }finally{
        isManaging = false;
    }
}

// 가구 관리 버튼 이벤트
closeFurnitureBtn.addEventListener('click', () => {
    if (!isManaging){
        furnitureModal.close();
    }
});

moveFurnitureBtn.addEventListener('click', () => {
    if (!isManaging && managedFurniture){
        startMovingFurniture(managedFurniture);
    }
});

storeFurnitureBtn.addEventListener('click', () => {
    if (managedFurniture){
        storeFurniture(managedFurniture);
    }
});

sellFurnitureBtn.addEventListener('click', () => {
    if (managedFurniture){
        sellInventoryItem(managedFurniture);
    }
});