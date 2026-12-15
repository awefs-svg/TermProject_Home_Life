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
    return user;
}

// 회원가입 <-> 로그인 화면 전환
authToggle.addEventListener('click', function(){
    isSignup = !isSignup;
    authSubmit.textContent = isSignup ? '회원가입' : '로그인';
    authToggle.textContent = isSignup ? '로그인하기' : '회원가입';
    authMessage.textContent = '';
});

// 회원가입 및 로그인 요청
authForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    
    const url = isSignup ? '/api/signup' : '/api/login';
    authMessage.textContent = '';
    authSubmit.disabled = true;

    // 새로운 로그인 요청을 시작할 때 이전 인증 정보 초기화
    if(!isSignup){ accessToken = null; }
    try{
        const response = await fetch(url,{
            method: 'POST',
            headers:{'Content-Type' : 'application/json'},
            body: JSON.stringify({ username, password })
        });
        const result = await response.json();
        if(!response.ok){ throw new Error(result.message || '요청에 실패했습니다.');}
        
        // 회원가입 성공 시 로그인 화면으로 전환
        if (isSignup){
            isSignup = false;
            authSubmit.textContent = '로그인';
            authToggle.textContent = '회원가입';

            authMessage.textContent = '회원가입이 완료되었습니다. 로그인해주세요.';
            return;
        }
        // 로그인 성공 시 JWT 저장
        accessToken = result.accessToken;

        // 로그인한 사용자의 실제 코인 조회
        await loadUser();

        // 게임 화면 표시
        authScreen.hidden = true;
        gameScreen.hidden = false;
    } catch(error){
        accessToken = null;
        authMessage.textContent = error.message;
    } finally{
        authSubmit.disabled = false;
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
const placementMessage = document.getElementById('placement-message');

const gridColumns = 8;
const gridRows = 6;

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

// 가구별 기본 정보
const furnitureItems = {
    bear: {
        name : '곰인형',
        emoji : itemIcons.doll,
        width : 1,
        height : 1
    },
    sofa: {
        name : '소파',
        emoji: itemIcons.sofa,
        width : 2,
        height : 1        
    }
};
let selectedFurniture = null;
let rotated = false;
let hoverCell = null;

// 이미 가구가 차지한 칸 저장
const occupiedCells = [];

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
    // 격자 밖으로 벗어나는지 확인
    if (column < 0 || row < 0 || column + width > gridColumns || row + height > gridRows){
        return false;
    }
    // 이미 가구가 놓인 칸인지 확인
    for (let r = row; r < row + height; r++){
        for (let c = column; c < column + width; c++){
            if (occupiedCells.includes(r*gridColumns + c)){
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
    const size = getFurnitureSize();
    preview.style.display = 'flex';

    // 미리보기 위치
    preview.style.left = (column / gridColumns * 100) + '%';
    preview.style.top = (row / gridRows * 100) + '%';

    // 미리보기 크기
    preview.style.width = (size.width / gridColumns * 100) + '%';
    preview.style.height = (size.height / gridRows * 100) + '%';

    // 미리보기 가구 표시
    preview.textContent = '';
    const emoji = document.createElement('span');
    emoji.textContent = selectedFurniture.emoji;
    if (rotated){
        emoji.style.transform = 'rotate(90deg)';
    }
    preview.appendChild(emoji);
    
    // 배치 가능 여부에 따라 색상 변경
    if (canPlace(column, row, size.width, size.height)){
        preview.style.backgroundColor = 'rgba(100, 180, 100, 0.4)';
        preview.style.borderColor = '#6a9b60';
        placementMessage.textContent = '배치 가능한 위치입니다.';
    }
    else {
        preview.style.backgroundColor = 'rgba(220, 80, 80, 0.4)';
        preview.style.borderColor = '#c65a5a';
        placementMessage.textContent = '배치할 수 없는 위치입니다.';
    }
}

// 배치할 가구 선택
function selectFurniture(itemId) {
    selectedFurniture = furnitureItems[itemId];
    rotated = false;
    hoverCell = null;
    preview.style.display = 'none';
    placementMessage.textContent = selectedFurniture.name + '을(를) 배치할 위치를 선택하세요.';
}

// 가구 회전
function rotateFurniture(){
    if (selectedFurniture === null){
        placementMessage.textContent = '먼저 가구를 선택하세요.';
        return ;
    }
    rotated = !rotated;
    
    placementMessage.textContent = '가구 방향을 변경했습니다.';

    // 현재 미리보기 위치에서 바로 회전 반영
    if (hoverCell !== null) {
        updatePreview(hoverCell.column, hoverCell.row);
    }
}

// 마우스가 움직이면 미리보기만 표시
houseGrid.addEventListener('mousemove', function(event){
    if (selectedFurniture === null){
        return;
    }
    const rect = houseGrid.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const column = Math.floor(x / (rect.width / gridColumns));
    const row = Math.floor(y / (rect.height / gridRows));

    if (column < 0 || column >= gridColumns || row < 0 || row >= gridRows){
        preview.style.display = 'none';
        hoverCell = null;
        return;
    }
    hoverCell = {column: column, row: row};
    updatePreview(column, row);
});

// 마우스가 격자 밖으로 나가면 미리보기 숨김
houseGrid.addEventListener('mouseleave', function(){
    hoverCell = null;
    preview.style.display = 'none';
});

// 격자를 클릭했을 때만 실제 가구 배치
houseGrid.addEventListener('click', function(event) {
    if(selectedFurniture === null){
        return;
    }
    const rect = houseGrid.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const column = Math.floor(x/ (rect.width / gridColumns));
    const row = Math.floor(y/ (rect.height / gridRows));
    const size = getFurnitureSize();

    // 배치할 수 없다면 가구를 생성하지 않음
    if (!canPlace(column, row, size.width, size.height)){
        placementMessage.textContent = '배치할 수 없는 위치입니다.';
        return;
    }

    // 가구 생성
    const furniture = document.createElement('div');
    furniture.className = 'placed-furniture';
    // 이모지 생성 및 회전
    const emoji = document.createElement('span');
    emoji.textContent = selectedFurniture.emoji;
    if (rotated){
        emoji.style.transform = 'rotate(90deg)';
    }
    furniture.appendChild(emoji);
    // 배치 위치
    furniture.style.left = (column / gridColumns * 100) + '%';
    furniture.style.top = (row / gridRows * 100) + '%';
    // 배치 크기
    furniture.style.width = (size.width / gridColumns * 100) + '%';
    furniture.style.height = (size.height / gridRows * 100) + '%';
    
    houseGrid.appendChild(furniture);

    // 배치한 가구가 차지하는 칸 기록
    for (let r = row; r < row + size.height; r++){
        for (let c = column; c < column + size.width; c++){
            occupiedCells.push(r * gridColumns + c);
        }
    }

    selectedFurniture = null;
    rotated = false;
    hoverCell = null;
    preview.style.display = 'none';
    placementMessage.textContent = '가구가 배치되었습니다.';
});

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
        const unsupported = item.width === null ||
                            item.height === null ||
                            item.category === 'plot';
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
    if (isBuying) return;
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
    if (!button) return;
    selectedCategory = button.dataset.category;
    shopCategories.querySelectorAll('button').forEach(btn => {
        btn.classList.remove('active');
    });
    button.classList.add('active');
    renderShopItems();
});