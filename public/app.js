// 로그인 성공 시 발급받는 JWT
let accessToken = null;
// HTML 요소 가져오기
const authScreen = document.getElementById('auth-screen');
const gameScreen = document.getElementById('game-screen');
const authForm = document.getElementById('auth-form');
const authSubmit = document.getElementById('auth-submit');
const authToggle = document.getElementById('auth-toggle');
const authMessage = document.getElementById('auth-message');
const userCoins = document.getElementById('user-coins');

// 현재 화면 모드 (false: 로그인 , true: 회원가입)
let isSignup = false;

// 로그인한 사용자 정보 및 코인 조회
async function loadUser() {
    const response = await fetch('/api/me',{
        headers:{Authorization: `Bearer ${accessToken}`}
    });
    const user = await response.json();

    if(!response.ok){ throw new Error(user.message || '사용자 정보를 불러오지 못했습니다.');}
    // DB에 저장된 보유 코인 표시
    userCoins.textContent = user.coins;

    // 프로필 정보 갱신
    updateProfileHeader(user);
    return user;
}

// 회원가입 <-> 로그인 화면 전환
authToggle.addEventListener('click', function(){
    isSignup = !isSignup;
    authSubmit.textContent = isSignup ? '회원가입' : '로그인';
    authToggle.textContent = isSignup ? '로그인하기' : '회원가입';
    authMessage.textContent = '';

    // 비밀번호 자동완성 모드 변경
    document.getElementById('password').autocomplete =
        isSignup ? 'new-password' : 'current-password';
});

// 회원가입 및 로그인 요청
authForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    
    const url = isSignup ? '/api/signup' : '/api/login';
    authMessage.textContent = '';
    authSubmit.disabled = true;

    // 요청 도중 로그인/회원가입 모드 변경 방지
    authToggle.disabled = true;
    accessToken = null;

    try{
        const response = await fetch(url,{
            method: 'POST',
            headers:{'Content-Type' : 'application/json'},
            body: JSON.stringify({ username, password })
        });
        const result = await response.json();
        if(!response.ok){ throw new Error(result.message || '요청에 실패했습니다.');}
        
        // 회원가입과 로그인 모두 JWT 저장
        accessToken = result.accessToken;

        if (!accessToken){
            throw new Error('로그인 정보를 발급받지 못했습니다.');
        }

        const user = result.user;
        // 사용자 정보 확인
        if (!user){
            throw new Error('사용자 정보를 불러오지 못했습니다.');
        }
        // 최초 프로필 설정 여부 확인
        if (!isProfileComplete(user)){
            openProfileSetup(user);
            return;
        }

        // 프로필 설정 완료 사용자는 게임으로 이동
        await enterGame();
    } 
    catch (error) {
        accessToken = null;

        authScreen.hidden = false;
        gameScreen.hidden = true;

        document.getElementById(
            'profile-setup-screen'
        ).hidden = true;

        authMessage.textContent = error.message;
    } 
    finally {
        authSubmit.disabled = false;
        authToggle.disabled = false;
    }
});

// 게임 코드 
function showInside() {
    document.getElementById('inside').style.display = 'block';
    document.getElementById('outside').style.display = 'none';
}
function showOutside() {
    document.getElementById('inside').style.display = 'none';
    document.getElementById('outside').style.display = 'block';
}

showInside();

const houseGrid = document.getElementById('house-grid');
const wallGrid = document.getElementById('wall-grid');
const gardenGrid = document.getElementById('garden-grid');

const placementMessage = document.getElementById('placement-message');
const cancelPlacementBtn = document.getElementById('cancelPlacementBtn');
const rotateFurnitureBtn = document.getElementById('rotateFurnitureBtn');

// 배치 영역별 정보
const placementAreas = {
    inside: {
        element: houseGrid,
        columns: 8,
        rows: 6,
        occupiedCells: []
    },
    wall: {
        element: wallGrid,
        columns: 8,
        rows: 2,
        occupiedCells: []
    },
    garden:{
        element: gardenGrid,
        columns: 8,
        rows: 6,
        occupiedCells: []
    }
};

// 현재 선택된 배치 영역
let selectedArea = 'inside';

// 상품의 설치 가능 영역 반환
function getItemArea(item){
    if (!item.width || !item.height){
        return null;
    }
    if (item.category === 'furniture' ||
        item.category === 'decoration'){
        return 'inside';
    }
    if (item.category === 'wall'){
        return 'wall';
    }
    if (['yard', 'outdoor', 'plot'].includes(item.category)){
        return 'garden';
    }
    return null;
}

// 벽지 및 바닥 상품 확인
function isDesignItem(item){
    return (
        (item.category === 'wall' &&
         item.subcategory === 'wallpaper') ||
        item.category === 'floor') 
        && item.width === null && item.height === null;
}

// 이미지가 없는 상품의 기본 이모지
const itemIcons = {
    sofa: '🛋️',
    bed: '🛏️',
    wardrobe: '🚪',
    desk: '🖥️',
    chair: '🪑',
    bookshelf: '📚',
    table: '🪑',
    drawer: '🗄️',
    doll: '🧸',
    plant: '🪴',
    lamp: '💡',
    rug: '🟫',
    vase: '🏺',
    mirror: '🪞',
    clock: '🕐',
    window: '🪟',
    painting: '🖼️',
    wallpaper: '🎨',
    wood: '🟫',
    tile: '⬜',
    vegetable: '🌱',
    fruit: '🌱',
    farmland: '🟫',
    pond: '💧',
    fountain: '⛲',
    fence: '🪵',
    tree: '🌳',
    path: '🪨',
    outdoor_decor: '🏡'
};

let selectedFurniture = null;
let rotated = false;
let hoverCell = null;
let isPlacing = false; // 가구 배치 요청 중복 실행 방지


// 반투명 미리보기 생성
const preview = document.createElement('div');
preview.className = 'furniture-preview';
houseGrid.appendChild(preview);

// 현재 가구의 회전된 크기 반환
function getFurnitureSize() {
    if (rotated){
        return {
            width: selectedFurniture.height,
            height: selectedFurniture.width
        };
    }
    return {
        width : selectedFurniture.width,
        height : selectedFurniture.height
    };
}

// 배치 가능한 위치인지 검사
function canPlace(column, row, width, height){
    // 현재 배치 영역 정보
    const grid = placementAreas[selectedArea];

    // 격자 밖으로 벗어나는지 확인
    if (column < 0 || row < 0 || column + width > grid.columns || row + height > grid.rows){
        return false;
    }
    // 이미 가구가 놓인 칸인지 확인
    for (let r = row; r < row + height; r++){
        for (let c = column; c < column + width; c++){
            if (grid.occupiedCells.includes(r*grid.columns + c)){
                return false;
            }
        }
    }
    return true;
}

// 배치 미리보기 업데이트
function updatePreview(column, row){
    if (selectedFurniture === null){
        preview.style.display = 'none';
        return ;
    }
    // 현재 배치 영역
    const grid = placementAreas[selectedArea];
    // 부모 요소가 다른 경우에만 이동
    if (preview.parentElement !== grid.element){
        grid.element.appendChild(preview);
    }

    const size = getFurnitureSize();
    preview.style.display = 'flex';

    // 미리보기 위치
    preview.style.left = (column / grid.columns * 100) + '%';
    preview.style.top = (row / grid.rows * 100) + '%';

    // 미리보기 크기
    preview.style.width = (size.width / grid.columns * 100) + '%';
    preview.style.height = (size.height / grid.rows * 100) + '%';

    // 기존 미리보기 요소 모두 제거
    preview.replaceChildren();

    // 실제 이미지가 있으면 미리보기에도 표시
    let visual;
    if (selectedFurniture.image_path){
        visual = document.createElement('img');
        visual.src = selectedFurniture.image_path;
        visual.alt = selectedFurniture.name;
    }else{
        visual = document.createElement('span');
        visual.textContent = selectedFurniture.emoji;
    }
    if (rotated){
        visual.style.transform = 'rotate(90deg)';
    }
    preview.appendChild(visual);

    // 남은 설치 가능 수량
    const remaining = movingFurniture !== null ? 1
    : getStoredItems(selectedFurniture.item_id).length;
    
    // 배치 가능 여부에 따라 색상 변경
    if (canPlace(column, row, size.width, size.height)){
        preview.style.backgroundColor = 'rgba(100, 180, 100, 0.4)';
        preview.style.borderColor = '#6a9b60';
        placementMessage.textContent = 
            `${selectedFurniture.name} 배치 가능 ` +
            `(남은 수량: ${remaining}개)`;
    }
    else {
        preview.style.backgroundColor = 'rgba(220, 80, 80, 0.4)';
        preview.style.borderColor = '#c65a5a';
        placementMessage.textContent = 
            `배치할 수 없는 위치입니다. ` +
            `(남은 수량: ${remaining}개)`;
    }
}

// 벽지 및 바닥 적용
async function applyDesign(item){
    if (isManaging || isPlacing){
        return;
    }
    if (!await showConfirm(
        '디자인 변경',
        `${item.name}을(를) 적용하시겠습니까?\n기존 디자인은 보관함으로 회수됩니다.`,
        '적용하기'
    )){
        return;
    }
    isManaging = true;
    try{
        const response = await fetch('/api/inventory/design', {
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
        await loadPlacedFurniture();
        inventoryModal.close();
        showInside();
    }catch(error){
        inventoryMessage.textContent = error.message;
    }finally{
        isManaging = false;
    }
}

// 배치할 가구 선택
function selectFurniture(item) {
    // 배치 요청 진행 중에는 선택 불가
    if (isPlacing || isManaging) {
        return;
    }
    // 이미 설치한 아이템 검사
    if (item.area !== null){
        return;
    }

    // 상품의 배치 가능 영역 확인
    const area = getItemArea(item);
    if (!area){
        inventoryMessage.textContent = '설치할 수 없는 아이템입니다.';
        return;
    }

    // 배치할 영역 저장
    selectedArea = area;
    selectedFurniture = {
        inventory_id: item.inventory_id,
        item_id: item.item_id,
        name: item.name,
        emoji: itemIcons[item.subcategory] || '📦',
        image_path: item.image_path,
        width: item.width,
        height: item.height
    };

    rotated = false;
    hoverCell = null;
    preview.style.display = 'none';
    inventoryModal.close();
    
    if (selectedArea === 'garden'){
        showOutside();
    }
    else {
        showInside();
    }

    rotateFurnitureBtn.hidden = false;
    cancelPlacementBtn.hidden = false;
    placementMessage.hidden = false;

    // 설치 가능한 수량 조회
    const remaining = getStoredItems(item.item_id).length;

    // 설치 영역 안내
    const areaName = selectedArea === 'garden' ? '정원'
        : selectedArea === 'wall' ? '벽면' : '실내';

    placementMessage.textContent = 
        `${item.name}의 ${areaName} 위치를 선택하세요. `
        + `(남은 수량: ${remaining}개)`;
}

// 가구 설치 취소
function cancelPlacement(){
    // 서버에 배치 요청 중이면 취소하지 않음
    if (isPlacing) { 
        return;
    }
    // 이동 중이었다면 기존 위치 복원
    if (movingFurniture !== null){
        movingFurniture = null;
        redrawPlacedFurniture();
    }
    selectedFurniture = null;
    rotated = false;
    hoverCell = null;
    // 미리보기 숨김
    preview.style.display = 'none';
    // 설치 취소 버튼 숨김
    rotateFurnitureBtn.hidden = true;
    cancelPlacementBtn.hidden = true;

    placementMessage.textContent = '';
    placementMessage.hidden = true;
}

// 가구 회전
function rotateFurniture(){
    // 배치 요청 중에는 회전 방지
    if (selectedFurniture === null || isPlacing){
        return ;
    }
    rotated = !rotated;
    placementMessage.textContent = '가구 방향을 변경했습니다.';
    // 현재 미리보기 위치에서 바로 회전 반영
    if (hoverCell !== null) {
        updatePreview(hoverCell.column, hoverCell.row);
    }
}

// 저장된 가구를 화면에 표시
function renderPlacedFurniture(item) {
    const grid = placementAreas[item.area];
    if (!grid){
        return;
    }

    const width = item.rotated ? item.height : item.width;
    const height = item.rotated ? item.width : item.height;
    const column = item.grid_x;
    const row = item.grid_y;

    const furniture = document.createElement('div');
    furniture.className = 'placed-furniture';
    // 추후 이동 및 회수 기능에 사용할 ID
    furniture.dataset.inventoryId = item.inventory_id;
    // 실제 이미지가 있으면 이미지 표시
    let visual;
    // 실제 이미지 또는 임시 이모지 출력
    if (item.image_path) {
        visual = document.createElement('img');
        visual.src = item.image_path;
        visual.alt = item.name;
    } else {
        visual = document.createElement('span');
        visual.textContent =
            itemIcons[item.subcategory] || '📦';
    }
    // 회전 상태 적용
    if (item.rotated) {
        visual.style.transform = 'rotate(90deg)';
    }
    furniture.appendChild(visual);

    // 가구 배치 위치
    furniture.style.left = (column / grid.columns * 100) + '%';
    furniture.style.top = (row / grid.rows * 100) + '%';

    // 가구 크기
    furniture.style.width = (width / grid.columns * 100) + '%';
    furniture.style.height = (height / grid.rows * 100) + '%';

    // 설치된 가구 클릭 시 관리 화면 표시
    furniture.addEventListener('click', event => {
        // 다른 가구를 배치하는 중에는 관리 화면을 열지 않음
        if (selectedFurniture !== null || isPlacing
            || isManaging || isFarming){
            return;
        }
        event.stopPropagation();

        // 밭은 농사 기능으로 연결
        if (item.category === 'plot'){
            handlePlotClick(item);
        }
        else{
           openFurnitureManager(item); 
        }
    });
    grid.element.appendChild(furniture);

    // 가구가 차지한 칸 기록
    for (let r = row; r < row + height; r++) {
        for (let c = column; c < column + width; c++) {
            grid.occupiedCells.push(r * grid.columns + c);
        }
    }
}

//  DB에 저장된 가구 배치 상태 복원
async function loadPlacedFurniture() {
    const response = await fetch('/api/inventory', {
        headers: {
            Authorization: `Bearer ${accessToken}`
        }
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(
            data.message || '가구 배치 정보 조회 실패'
        );
    }

    inventoryProducts = data;

    // 재배 중인 작물 정보 조회
    await loadFarmCrops();
    // 기존 화면 출력 함수 재사용
    redrawPlacedFurniture();
    // 밭 위에 작물 표시
    updateFarmVisuals();
}

// 배치 영역별 마우스 이벤트 등록
for (const [area, grid] of Object.entries(placementAreas)){
    // 마우스 이동 시 미리보기 표시
    grid.element.addEventListener('mousemove', event => {
        if (selectedFurniture === null ||
            selectedArea !== area ||
            isPlacing){
            return;
        }

        const rect = grid.element.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const column = Math.floor(x / (rect.width / grid.columns));
        const row = Math.floor(y / (rect.height / grid.rows));

        if (column < 0 || column >= grid.columns ||
            row < 0 || row >= grid.rows){
            preview.style.display = 'none';
            hoverCell = null;
            return;
        }
        hoverCell = { column, row };
        updatePreview(column, row);
    });

    // 격자 밖으로 이동 시 미리보기 숨김
    grid.element.addEventListener('mouseleave', () => {
        if (selectedArea !== area){
            return;
        }
        hoverCell = null;
        preview.style.display = 'none';
    });

    // 격자 클릭 시 실제 아이템 배치
    grid.element.addEventListener('click', async event => {
        if (selectedFurniture === null ||
            selectedArea !== area ||
            isPlacing || isManaging){
            return;
        }

        const rect = grid.element.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const column = Math.floor(x / (rect.width / grid.columns));
        const row = Math.floor(y / (rect.height / grid.rows));
        const size = getFurnitureSize();

        if (!canPlace(column, row, size.width, size.height)){
            placementMessage.textContent = '배치할 수 없는 위치입니다.';
            return;
        }

        isPlacing = true;
        rotateFurnitureBtn.disabled = true;
        cancelPlacementBtn.disabled = true;
        let saved = false;

        // 연속 배치 가능 여부
        let continuePlacement = false;

        // 현재 상품 및 이동 상태 저장
        const itemId = selectedFurniture.item_id;
        const isMoving = movingFurniture !== null;
        try{
            const response = await fetch('/api/inventory/place', {
                method: movingFurniture !== null ? 'PUT' : 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`
                },
                body: JSON.stringify({
                    inventory_id: selectedFurniture.inventory_id,
                    // 실제 배치 영역 전송
                    area: selectedArea,
                    grid_x: column,
                    grid_y: row,
                    rotated: rotated ? 1 : 0
                })
            });
            const data = await response.json();
            if (!response.ok){
                throw new Error(data.message);
            }
            saved = true;
            // 서버의 최신 보관함 및 배치 정보 조회
            await loadPlacedFurniture();
            // 신규 설치인 경우 연속 배치 확인
            if (!isMoving) {
                const remainingItems = getStoredItems(itemId);
                if (remainingItems.length > 0) {
                    // 다음 보관 아이템으로 변경
                    selectedFurniture.inventory_id =
                        remainingItems[0].inventory_id;

                    continuePlacement = true;

                    hoverCell = null;
                    preview.style.display = 'none';
                    placementMessage.textContent =
                        `${selectedFurniture.name} 설치 완료! ` +
                        `(남은 수량: ${remainingItems.length}개)`;
                }
            }
        }catch(error){
            console.error('아이템 배치 오류:', error);
            if (!saved){
                placementMessage.hidden = false;
                placementMessage.textContent = error.message;
            }else{
                alert('저장은 완료되었습니다. 화면을 새로고침 해주세요.');
            }
        }finally{
            isPlacing = false;
            rotateFurnitureBtn.disabled = false;
            cancelPlacementBtn.disabled = false;
            // 남은 아이템이 없거나 이동 완료 시 종료
            if (saved && !continuePlacement){
                movingFurniture = null;
                cancelPlacement();
            }
        }
    });
}

// 적용된 벽지 및 바닥 클릭 시 관리 모달 표시
for (const area of ['inside', 'wall']) {
    const grid = placementAreas[area];
    grid.element.addEventListener('click', event => {
        // 아이템 배치 및 관리 중에는 실행하지 않음
        if (selectedFurniture !== null ||
            isPlacing || isManaging) {
            return;
        }
        // 설치된 가구나 장식품 클릭은 제외
        if (event.target.closest('.placed-furniture')) {
            return;
        }
        // 현재 영역에 적용된 디자인 조회
        const design = inventoryProducts.find(item =>
            item.area === area &&
            isDesignItem(item)
        );
        if (design) {
            openFurnitureManager(design);
        }
    });
}

// 상점 관련 요소
const shopModal = document.getElementById('shopModal');
const shopBtn = document.getElementById('shopBtn');
const closeShopBtn = document.getElementById('closeShopBtn');
const shopItems = document.getElementById('shopItems');
const shopCategories = document.getElementById('shopCategories');
const shopMessage = document.getElementById('shopMessage');

let shopProducts = [];
let selectedCategory = 'all';
let isBuying = false;

// 상품 목록 조회
async function loadShopItems() {
    try {
        const response = await fetch('/api/items');

        if (!response.ok) {
            throw new Error('상품 조회 실패');
        }
        shopProducts = await response.json();
        renderShopItems();
    } catch (error) {
        console.error(error);
        shopMessage.textContent = '상품 목록을 불러오지 못했습니다.';
    }
}

// 상품 목록 화면 출력
function renderShopItems() {
    shopItems.innerHTML = '';
    const filteredProducts = shopProducts.filter(item => {
        if (selectedCategory === 'all') {
            return true;
        }
        // 정원 상품은 두 카테고리를 함께 표시
        if (selectedCategory === 'garden') {
            return item.category === 'yard' ||
                   item.category === 'outdoor';
        }
        return item.category === selectedCategory;
    });
    for (const item of filteredProducts) {
        const card = document.createElement('div');
        card.className = 'shop-card';
        const image = document.createElement('div');
        image.className = 'shop-item-image';

        // 상품 이미지가 등록되어 있는 경우
        if (item.image_path) {
            const img = document.createElement('img');
            img.src = item.image_path;
            img.alt = item.name;
            image.appendChild(img);
        } else {
            image.textContent = itemIcons[item.subcategory] || '📦';
        }

        const name = document.createElement('h4');
        name.textContent = item.name;

        const price = document.createElement('p');
        price.textContent = `${item.buy_price}G`;

        const buyBtn = document.createElement('button');
        buyBtn.textContent = '구매하기';

        // 아직 사용 기능이 구현되지 않은 상품
        const unsupported = getItemArea(item) === null && 
            !isDesignItem(item) && item.category !== 'seed';
        if (unsupported) {
            buyBtn.textContent = '준비 중';
        }

        buyBtn.disabled = unsupported || isBuying;
        buyBtn.addEventListener('click', () => {
            buyShopItem(item.id);
        });
        card.append(image, name, price, buyBtn);
        shopItems.appendChild(card);
    }
}

// 상품 구매
async function buyShopItem(itemId) {
    // 구매 버튼 연속 클릭 방지
    if (isBuying) {
        return;
    }
    isBuying = true;
    renderShopItems();
    try {
        const response = await fetch('/api/shop/buy', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`
            },
            body: JSON.stringify({ itemId })
        });
        const data = await response.json();
        shopMessage.textContent = data.message;

        if (!response.ok) {
            return;
        }
        // 기존 사용자 정보 조회 함수 재사용
        await loadUser();

        // 구매 성공 시 캐릭터 안내 및 표정 변경
        showGuideMessage(
            'shop', '구매 완료! 보관함에서 새로운 아이템을 확인해 보자!', 'happy'
        );
    } catch (error) {
        console.error(error);
        shopMessage.textContent = '구매 중 오류가 발생했습니다.';
    } finally {
        isBuying = false;
        renderShopItems();
    }
}

// 상점 열기
shopBtn.addEventListener('click', async () => {
    selectedCategory = 'all';
    shopMessage.textContent = '';
    // 카테고리 선택 상태 초기화
    shopCategories.querySelectorAll('button').forEach(btn=>{
        btn.classList.remove('active');
    })
    // 전체 카테고리 선택 표시
    shopCategories.querySelector('[data-category="all"]')
        .classList.add('active');
    shopModal.showModal();
    await loadShopItems();
});

// 상점 닫기
closeShopBtn.addEventListener('click', () => {
    shopModal.close();
});

// 상품 카테고리 선택
shopCategories.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) { 
        return;
    }
    selectedCategory = button.dataset.category;
    shopCategories.querySelectorAll('button').forEach(btn => {
        btn.classList.remove('active');
    });
    button.classList.add('active');
    renderShopItems();
});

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

// 로그아웃
const logoutBtn = document.getElementById('logoutBtn');
logoutBtn.addEventListener('click', async() => {
    if (isPlacing || isManaging || isBuying) {
        return;
    }
    // 게임 자체 확인 모달
    if (!await showConfirm(
        '로그아웃',
        '로그아웃 하시겠습니까?\n저장된 가구와 아이템은 유지됩니다.',
        '로그아웃'
    )){
        return;
    }
    accessToken = null;
    window.location.reload();
});

// 공통 확인 모달 
const confirmModal = document.getElementById('confirmModal');
const confirmTitle = document.getElementById('confirmTitle');
const confirmMessage = document.getElementById('confirmMessage');
const confirmOkBtn = document.getElementById('confirmOkBtn');
const confirmCancelBtn = document.getElementById('confirmCancelBtn');

// 공통 확인창
function showConfirm(title, message, buttonText, danger = false){
    return new Promise(resolve => {
        confirmTitle.textContent = title;
        confirmMessage.textContent = message;
        confirmOkBtn.textContent = buttonText;
        confirmOkBtn.classList.toggle('danger', danger);

        confirmOkBtn.onclick = () => {
            confirmModal.close();
            resolve(true);
        };

        confirmCancelBtn.onclick = () => {
            confirmModal.close();
            resolve(false);
        };

        // ESC 키를 누른 경우 취소 처리
        confirmModal.oncancel = event => {
            event.preventDefault();
            confirmModal.close();
            resolve(false);
        };
        confirmModal.showModal();
    });
}