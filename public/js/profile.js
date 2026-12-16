
// 프로필 및 캐릭터 관리 기능

// 선택 가능한 캐릭터 정보
const profileCharacters = {
    male_1: {
        name: '남자 1',
        gender: '남성'
    },
    male_2: {
        name: '남자 2',
        gender: '남성'
    },
    female_1: {
        name: '여자 1',
        gender: '여성'
    },
    female_2: {
        name: '여자 2',
        gender: '여성'
    }
};

// 프로필 항목별 변경 비용
const PROFILE_CHANGE_COST = 5000;

// 현재 로그인한 사용자 정보
let currentProfile = null;

// 선택한 캐릭터
let setupCharacter = null;
let editCharacter = null;

// 중복 요청 방지
let isSavingProfile = false;
let isOpeningProfile = false;

// 최초 프로필 설정 화면
const profileSetupScreen =
    document.getElementById('profile-setup-screen');
const profileSetupForm =
    document.getElementById('profileSetupForm');
const setupNickname =
    document.getElementById('setupNickname');
const setupCharacters =
    document.getElementById('setupCharacters');
const setupGender =
    document.getElementById('setupGender');
const setupProfileMessage =
    document.getElementById('setupProfileMessage');
const startGameBtn =
    document.getElementById('startGameBtn');

// 프로필 조회 모달
const profileModal =
    document.getElementById('profileModal');
const profileBtn =
    document.getElementById('profileBtn');
const profileViewMessage =
    document.getElementById('profileViewMessage');

// 프로필 수정 모달
const editProfileModal =
    document.getElementById('editProfileModal');
const editProfileForm =
    document.getElementById('editProfileForm');
const editNickname =
    document.getElementById('editNickname');
const editCharacters =
    document.getElementById('editCharacters');
const editGender =
    document.getElementById('editGender');
const editProfileMessage =
    document.getElementById('editProfileMessage');
const saveProfileBtn =
    document.getElementById('saveProfileBtn');

// 캐릭터 공통 기능

// 캐릭터 이미지 경로 반환
function getCharacterImage(characterType, imageType = 'full') {
    if (!Object.hasOwn(profileCharacters, characterType)) {
        return '';
    }

    const imageTypes = [
        'full',
        'basic',
        'talking',
        'happy',
        'profile'
    ];

    if (!imageTypes.includes(imageType)) {
        return '';
    }
    return `/assets/characters/${characterType}/${imageType}.png`;
}

// 프로필 설정 완료 여부 확인
function isProfileComplete(user) {
    return Boolean(
        user &&
        typeof user.nickname === 'string' &&
        user.nickname.trim().length >= 2 &&
        user.nickname.trim().length <= 10 &&
        Object.hasOwn(
            profileCharacters,
            user.character_type
        )
    );
}

// 캐릭터 목록 생성
function renderCharacterChoices(container, selected, onSelect) {
    container.replaceChildren();
    for (const [type, character] of Object.entries(profileCharacters)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'character-option';
        button.setAttribute(
            'aria-pressed',
            String(type === selected)
        );
        if (type === selected) {
            button.classList.add('selected');
        }

        // 실제 캐릭터 전신 이미지
        const image = document.createElement('img');
        image.src = getCharacterImage(type, 'full');
        image.alt = character.name;
        image.draggable = false;

        // 캐릭터 이름
        const label = document.createElement('span');
        label.className = 'character-label';
        label.textContent = character.name;

        // 선택 여부 표시
        const check = document.createElement('span');
        check.className = 'character-check';
        check.textContent = type === selected ? '✓' : '';
        button.append(image, label, check);
        button.addEventListener('click', function () {
            if (isSavingProfile) {
                return; 
            }
            onSelect(type);
        });

        container.appendChild(button);
    }
}

// 성별 표시
function updateCharacterGender(element, characterType) {
    const character = profileCharacters[characterType];
    element.textContent = character
        ? `선택한 캐릭터 성별: ${character.gender}`
        : '캐릭터를 선택해 주세요.';
}

// 닉네임 유효성 검사
function isValidNickname(nickname) {
    const length = nickname.trim().length;
    return length >= 2 && length <= 10;
}

// 최초 프로필 설정

// 최초 설정 화면 표시
function openProfileSetup(user) {
    currentProfile = user;
    setupNickname.value = user.nickname || '';

    setupCharacter = Object.hasOwn(
        profileCharacters,
        user.character_type
    ) ? user.character_type : null;

    setupProfileMessage.textContent = '';
    renderSetupCharacters();
    authScreen.hidden = true;
    gameScreen.hidden = true;
    profileSetupScreen.hidden = false;
    setupNickname.focus();
}

// 최초 설정 캐릭터 목록 갱신
function renderSetupCharacters() {
    renderCharacterChoices(
        setupCharacters,
        setupCharacter,
        function (type) {
            setupCharacter = type;
            renderSetupCharacters();
        }
    );
    updateCharacterGender(setupGender, setupCharacter);
    updateStartGameButton();
}

// 게임 시작 버튼 활성화 여부
function updateStartGameButton() {
    startGameBtn.disabled =
        isSavingProfile ||
        !isValidNickname(setupNickname.value) ||
        !Object.hasOwn(profileCharacters, setupCharacter);
}

setupNickname.addEventListener(
    'input',
    updateStartGameButton
);

// 게임 화면 진입
async function enterGame() {
    // 기존 사용자 정보 및 코인 갱신
    const user = await loadUser();
    if (!isProfileComplete(user)) {
        openProfileSetup(user);
        return;
    }

    // 기존 가구, 정원 및 농사 데이터 복원
    await loadPlacedFurniture();
    authScreen.hidden = true;
    profileSetupScreen.hidden = true;
    gameScreen.hidden = false;
}

// 서버에 프로필 저장 요청
async function saveUserProfile(nickname, characterType) {
    const response = await fetch('/api/me/profile', {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
            nickname: nickname.trim(),
            character_type: characterType
        })
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.message || '프로필 저장에 실패했습니다.'
        );
    }
    updateProfileHeader(result.user);
    return result.user;
}

// 최초 프로필 설정 완료
profileSetupForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (isSavingProfile) { 
        return; 
    }

    if (
        !isValidNickname(setupNickname.value) ||
        !Object.hasOwn(profileCharacters, setupCharacter)
    ) {
        setupProfileMessage.textContent = '닉네임과 캐릭터를 확인해 주세요.';
        return;
    }

    isSavingProfile = true;
    updateStartGameButton();
    setupNickname.disabled = true;
    setupProfileMessage.textContent = '프로필을 저장하고 있어요.';
    try {
        await saveUserProfile(
            setupNickname.value,
            setupCharacter
        );
        await enterGame();
    } catch (error) {
        setupProfileMessage.textContent = error.message;
    } finally {
        isSavingProfile = false;
        setupNickname.disabled = false;
        updateStartGameButton();
    }
});

// 최초 설정 화면에서 로그인 화면으로 돌아가기
document.getElementById('setupLogoutBtn')
    .addEventListener('click', function () {
        if (isSavingProfile) { 
            return; 
        }
        accessToken = null;
        window.location.reload();
    });

// 게임 상단 프로필 표시

function updateProfileHeader(user) {
    currentProfile = user;
    userCoins.textContent = user.coins;
    const image =
        document.getElementById('headerProfileImage');
    const nickname =
        document.getElementById('headerNickname');
    if (!isProfileComplete(user)) {
        image.removeAttribute('src');
        nickname.textContent = '';
        return;
    }
    image.src = getCharacterImage(
        user.character_type,
        'profile'
    );
    nickname.textContent = user.nickname;
    
    // 캐릭터 안내창 정보 갱신
    if (typeof refreshCharacterGuides === 'function') {
        refreshCharacterGuides();
    }    
}

// 프로필 조회

function renderProfileInfo(user) {
    const character =
        profileCharacters[user.character_type];
    document.getElementById('profileAvatar').src =
        getCharacterImage(user.character_type, 'profile');
    document.getElementById('profileNickname').textContent =
        user.nickname;
    document.getElementById('profileUsername').textContent =
        user.username;
    document.getElementById('profileNicknameInfo').textContent =
        user.nickname;
    document.getElementById('profileCharacter').textContent =
        character?.name || '미설정';
    document.getElementById('profileGender').textContent =
        character?.gender || '미설정';
    document.getElementById('profileCoins').textContent =
        `${Number(user.coins).toLocaleString('ko-KR')} G`;
}

// 프로필 버튼 클릭
profileBtn.addEventListener('click', async function () {
    if (
        isOpeningProfile ||
        isSavingProfile ||
        profileModal.open
    ) {
        return;
    }

    isOpeningProfile = true;
    profileBtn.disabled = true;
    profileViewMessage.textContent = '';

    try {
        // 최신 사용자 정보 및 코인 조회
        const user = await loadUser();
        renderProfileInfo(user);
        profileModal.showModal();
    } catch (error) {
        alert(error.message);
    } finally {
        isOpeningProfile = false;
        profileBtn.disabled = false;
    }
});

// 프로필 닫기
document.getElementById('closeProfileBtn')
    .addEventListener('click', function () {
        profileModal.close();
    });

// 프로필 수정
// 수정 화면 캐릭터 목록 갱신
function renderEditCharacters() {
    renderCharacterChoices(
        editCharacters,
        editCharacter,
        function (type) {
            editCharacter = type;

            renderEditCharacters();
        }
    );
    updateCharacterGender(editGender, editCharacter);
    updateSaveProfileButton();
}

// 변경된 프로필 항목별 비용 계산
function calculateProfileChangeCost() {
    if (!currentProfile) {
        return {
            nicknameCost: 0,
            characterCost: 0,
            totalCost: 0
        };
    }
    const nicknameCost =
        editNickname.value.trim() !== currentProfile.nickname
            ? PROFILE_CHANGE_COST : 0;
    const characterCost =
        editCharacter !== currentProfile.character_type
            ? PROFILE_CHANGE_COST : 0;
    return {
        nicknameCost,
        characterCost,
        totalCost: nicknameCost + characterCost
    };
}
// 프로필 변경 비용 화면 갱신
function renderProfileChangeCost() {
    if (!currentProfile) {
        return;
    }
    const {
        nicknameCost,
        characterCost,
        totalCost
    } = calculateProfileChangeCost();
    const coins = Number(currentProfile.coins);
    const remainingCoins = coins - totalCost;

    document.getElementById('editCurrentCoins').textContent =
        `${coins.toLocaleString('ko-KR')} G`;

    document.getElementById('nicknameChangeCost').textContent =
        `${nicknameCost.toLocaleString('ko-KR')} G`;

    document.getElementById('characterChangeCost').textContent =
        `${characterCost.toLocaleString('ko-KR')} G`;

    document.getElementById('totalProfileCost').textContent =
        `${totalCost.toLocaleString('ko-KR')} G`;

    document.getElementById('remainingProfileCoins').textContent =
        remainingCoins >= 0
            ? `${remainingCoins.toLocaleString('ko-KR')} G`
            : '변경 불가';

    document.getElementById('profileCostWarning').hidden =
        remainingCoins >= 0;
}

// 저장 버튼 활성화 여부
function updateSaveProfileButton() {
    const {totalCost} = calculateProfileChangeCost();
    // 변경 비용 실시간 표시
    renderProfileChangeCost();

    saveProfileBtn.disabled =
        isSavingProfile ||
        !isValidNickname(editNickname.value) ||
        !Object.hasOwn(profileCharacters, editCharacter) ||
        totalCost === 0 ||
        Number(currentProfile.coins) < totalCost;
    
    // 변경된 정보가 없는 경우 & 코인이 부족한 경우
    totalCost === 0 || Number(currentProfile.coins) < totalCost;
}
editNickname.addEventListener(
    'input',
    updateSaveProfileButton
);

// 프로필 수정 화면 열기
document.getElementById('editProfileBtn')
    .addEventListener('click', function () {
        if (!currentProfile || isSavingProfile) { 
            return; 
        }
        editNickname.value = currentProfile.nickname;
        editCharacter = currentProfile.character_type;
        editProfileMessage.textContent = '';
        renderEditCharacters();
        profileModal.close();
        editProfileModal.showModal();
    });

// 프로필 수정 취소
document.getElementById('closeEditProfileBtn')
    .addEventListener('click', function () {
        if (isSavingProfile) { 
            return; 
        }
        editProfileModal.close();
        renderProfileInfo(currentProfile);
        profileModal.showModal();
    });

// ESC 키로 수정 화면 닫기
editProfileModal.addEventListener('cancel', function (event) {
    event.preventDefault();
    if (isSavingProfile) { 
        return; 
    }
    editProfileModal.close();
    renderProfileInfo(currentProfile);
    profileModal.showModal();
});

// 프로필 변경사항 저장
editProfileForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (isSavingProfile) { 
        return; 
    }
    if (
        !isValidNickname(editNickname.value) ||
        !Object.hasOwn(profileCharacters, editCharacter)
    ) {
        editProfileMessage.textContent =
            '닉네임과 캐릭터를 확인해 주세요.';
        return;
    }

    // 변경 비용 계산
    const { totalCost } = calculateProfileChangeCost();

    if (totalCost === 0) {
        editProfileMessage.textContent = '변경된 정보가 없습니다.';
        return;
    }

    // 코인 부족 검사
    if (Number(currentProfile.coins) < totalCost) {
        editProfileMessage.textContent = '보유 코인이 부족합니다.';
        return;
    }

    // 중복 요청 및 변경 방지
    isSavingProfile = true;
    editNickname.disabled = true;
    updateSaveProfileButton();
    editProfileMessage.textContent = '저장 중입니다.';

    try {
        // 기존 공통 확인 모달 활용
        const confirmed = await showConfirm(
            '프로필 변경',
            `${totalCost.toLocaleString('ko-KR')} G를 사용하여 프로필을 변경하시겠습니까?\n사용한 코인은 반환되지 않습니다.`,
            '변경하기'
        );

        if (!confirmed) {
            editProfileMessage.textContent = '프로필 변경이 취소되었습니다.';
            return;
        }

        editProfileMessage.textContent = '저장 중입니다.';
        
        // 기존 프로필 저장 API 호출
        const user = await saveUserProfile(
            editNickname.value,
            editCharacter
        );

        // 변경된 프로필 정보 표시
        renderProfileInfo(user);
        editProfileModal.close();

        // 변경 완료 안내
        profileViewMessage.textContent = '프로필이 변경되었습니다.';
        profileModal.showModal();

    } catch (error) {
        editProfileMessage.textContent = error.message;
    } finally {
        isSavingProfile = false;
        editNickname.disabled = false;
        updateSaveProfileButton();
    }
});
