# Node.js 24 실행 환경 사용
FROM node:24-bookworm-slim

# 컨테이너 내부 작업 경로
WORKDIR /app

# 프로젝트 의존성 파일 복사
COPY package.json package-lock.json ./

# 필요한 라이브러리 설치
RUN npm ci

# 프로젝트 코드 및 이미지 리소스 복사
COPY . .

# SQLite 데이터 저장 디렉터리 생성
RUN mkdir -p /app/data

# 서버 포트 설정
ENV PORT=3000

# 컨테이너에서 사용하는 포트
EXPOSE 3000

# DB 초기화 후 게임 서버 실행
CMD ["sh", "-c", "node scripts/init-db.js && npm start"]