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

// 공통 확인 모달 관련 요소
const confirmModal = document.getElementById('confirmModal');
const confirmTitle = document.getElementById('confirmTitle');
const confirmMessage = document.getElementById('confirmMessage');
const confirmCancelBtn = document.getElementById('confirmCancelBtn');
const confirmOkBtn = document.getElementById('confirmOkBtn');

// 공통 확인 모달
function showConfirm(title, message, okText = '확인') {
    // 중복 모달 실행 방지
    if (confirmModal.open) {
        return Promise.resolve(false);
    }

    return new Promise(resolve => {
        confirmTitle.textContent = title;
        confirmMessage.textContent = message;
        confirmOkBtn.textContent = okText;

        // 판매 및 로그아웃 버튼 색상 구분
        confirmOkBtn.classList.toggle(
            'danger',
            okText.includes('판매') || okText === '로그아웃'
        );

        // 확인 버튼
        confirmOkBtn.onclick = () => {
            confirmModal.close();
            resolve(true);
        };

        // 취소 버튼
        confirmCancelBtn.onclick = () => {
            confirmModal.close();
            resolve(false);
        };

        // ESC 키를 누른 경우
        confirmModal.oncancel = event => {
            event.preventDefault();
            confirmModal.close();
            resolve(false);
        };
        confirmModal.showModal();
    });
}

// 로그아웃 기능
document.getElementById('logoutBtn')
    .addEventListener('click', async () => {
        // 작업 진행 중 로그아웃 제한
        if (isPlacing || isManaging || isBuying ||
            isFarming || isSellingCrop || isSavingProfile) {
            return;
        }

        const confirmed = await showConfirm(
            '로그아웃',
            '로그아웃 하시겠습니까?\n저장된 가구와 아이템은 유지됩니다.',
            '로그아웃'
        );

        if (!confirmed) {
            return;
        }
        accessToken = null;
        window.location.reload();
    });