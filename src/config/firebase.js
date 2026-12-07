// Firebase 웹 앱 설정 (검토 의견 5·6: 로그인·기록·순위표)
//
// Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹) → "SDK 설정 및 구성"의 값을 붙여 넣는다.
// 웹 설정값은 비밀번호가 아니라 공개돼도 되는 식별자다. 보안은 firestore.rules가 맡는다.
// 값이 비어 있으면 게임은 "로컬 모드"(이 브라우저 안에서만 기록·순위 저장)로 동작한다.
//
// .env.local 또는 GitHub Actions 변수(VITE_FIREBASE_*)로 넣어도 된다 — 그쪽이 우선한다.
const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
};

export const firebaseEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
