// 계정·기록·순위 백엔드 (검토 의견 5·6)
// - FirebaseBackend: Google 로그인 + Firestore `users/{uid}` 문서
// - LocalBackend: Firebase 설정이 없을 때. 닉네임만 정하고 이 브라우저 안에서 기록·순위를 저장
// 두 구현은 같은 인터페이스를 가진다.
//
// 순위 기준: 최고 도달 라운드(bestRound) 내림차순 → 같은 라운드면 최고 점수(bestScore) 내림차순
import { firebaseConfig, firebaseEnabled } from '../config/firebase.js';
import { load, save } from '../core/storage.js';

export const NICK_RULE = /^[\p{L}\p{N}_\- ]{2,12}$/u;

/** (round, score) 쌍 비교: a가 b보다 좋으면 양수 */
export function compareRecord(a, b) {
  return (a.bestRound - b.bestRound) || (a.bestScore - b.bestScore);
}

class Emitter {
  constructor() { this._subs = new Set(); this.user = null; }
  onUser(fn) { this._subs.add(fn); fn(this.user); return () => this._subs.delete(fn); }
  _setUser(u) { this.user = u; for (const fn of this._subs) fn(u); }
}

// ───────────────────────── 로컬 모드 ─────────────────────────
class LocalBackend extends Emitter {
  constructor() {
    super();
    this.mode = 'local';
    this.label = '로컬 모드 (이 브라우저에만 저장)';
  }

  async init() {
    const cur = load('local-current', null);
    const users = this._users();
    this._setUser(cur && users[cur] ? { uid: cur, nickname: users[cur].nickname, provider: 'local' } : null);
  }

  _users() { return load('local-users', {}); }

  /** 로컬 모드의 "로그인" = 닉네임 입력. UI가 닉네임 창을 띄운 뒤 setNickname을 부른다. */
  async signIn() { return { needNickname: true }; }

  async signOut() {
    save('local-current', null);
    this._setUser(null);
  }

  async setNickname(nickname) {
    const users = this._users();
    const uid = 'local:' + nickname.toLowerCase();
    users[uid] ||= { nickname, bestRound: 0, bestScore: 0, plays: 0 };
    users[uid].nickname = nickname;
    save('local-users', users);
    save('local-current', uid);
    this._setUser({ uid, nickname, provider: 'local' });
  }

  async getMyRecord() {
    if (!this.user) return null;
    return this._users()[this.user.uid] || null;
  }

  async submitRun({ round, score }) {
    if (!this.user) return null;
    const users = this._users();
    const rec = users[this.user.uid];
    const prev = { ...rec };
    rec.plays = (rec.plays || 0) + 1;
    const isNewBest = compareRecord({ bestRound: round, bestScore: score }, rec) > 0;
    if (isNewBest) Object.assign(rec, { bestRound: round, bestScore: score });
    save('local-users', users);
    return { record: rec, prev, isNewBest };
  }

  async getTop(n = 20) {
    return Object.entries(this._users())
      .map(([uid, r]) => ({ uid, ...r }))
      .filter((r) => r.bestRound > 0)
      .sort((a, b) => compareRecord(b, a))
      .slice(0, n);
  }

  async getMyRank() {
    const me = await this.getMyRecord();
    if (!me || !me.bestRound) return null;
    const all = Object.values(this._users()).filter((r) => r.bestRound > 0);
    return { rank: all.filter((r) => compareRecord(r, me) > 0).length + 1, total: all.length };
  }
}

// ───────────────────────── Firebase ─────────────────────────
class FirebaseBackend extends Emitter {
  constructor() {
    super();
    this.mode = 'firebase';
    this.label = 'Google 계정';
  }

  async init() {
    // Firebase SDK는 설정이 있을 때만 불러온다 (로컬 모드 번들 크기 절약)
    const [{ initializeApp }, auth, fs] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);
    this.A = auth;
    this.F = fs;
    const app = initializeApp(firebaseConfig);
    this.auth = auth.getAuth(app);
    this.db = fs.getFirestore(app);
    // 팝업이 막힌 환경에서 리다이렉트로 돌아온 경우 처리
    auth.getRedirectResult(this.auth).catch(() => {});
    await new Promise((resolve) => {
      let first = true;
      auth.onAuthStateChanged(this.auth, async (u) => {
        if (!u) {
          this._setUser(null);
        } else {
          const snap = await fs.getDoc(fs.doc(this.db, 'users', u.uid)).catch(() => null);
          const nickname = snap?.exists() ? snap.data().nickname : null;
          this._setUser({ uid: u.uid, nickname, provider: 'google', displayName: u.displayName || '' });
        }
        if (first) { first = false; resolve(); }
      });
    });
  }

  async signIn() {
    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = this.A;
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(this.auth, provider);
    } catch (e) {
      if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(this.auth, provider);
        return {};
      }
      throw e;
    }
    return { needNickname: !this.user?.nickname };
  }

  async signOut() {
    await this.A.signOut(this.auth);
  }

  async setNickname(nickname) {
    const { doc, setDoc, serverTimestamp } = this.F;
    const uid = this.auth.currentUser?.uid;
    if (!uid) throw new Error('로그인이 필요합니다');
    const ref = doc(this.db, 'users', uid);
    const snap = await this.F.getDoc(ref);
    const base = snap.exists() ? {} : { bestRound: 0, bestScore: 0, plays: 0, createdAt: serverTimestamp() };
    await setDoc(ref, { ...base, nickname, updatedAt: serverTimestamp() }, { merge: true });
    this._setUser({ ...this.user, nickname });
  }

  async getMyRecord() {
    if (!this.user) return null;
    const snap = await this.F.getDoc(this.F.doc(this.db, 'users', this.user.uid));
    return snap.exists() ? snap.data() : null;
  }

  async submitRun({ round, score }) {
    if (!this.user?.nickname) return null;
    const { doc, runTransaction, serverTimestamp } = this.F;
    const ref = doc(this.db, 'users', this.user.uid);
    return runTransaction(this.db, async (tx) => {
      const snap = await tx.get(ref);
      const rec = snap.exists() ? snap.data() : { nickname: this.user.nickname, bestRound: 0, bestScore: 0, plays: 0 };
      const prev = { ...rec };
      const isNewBest = compareRecord({ bestRound: round, bestScore: score }, rec) > 0;
      const next = {
        nickname: rec.nickname || this.user.nickname,
        plays: (rec.plays || 0) + 1,
        bestRound: isNewBest ? round : rec.bestRound,
        bestScore: isNewBest ? score : rec.bestScore,
        updatedAt: serverTimestamp(),
      };
      tx.set(ref, next, { merge: true });
      return { record: { ...rec, ...next }, prev, isNewBest };
    });
  }

  async getTop(n = 20) {
    const { collection, query, orderBy, limit, where, getDocs } = this.F;
    const q = query(collection(this.db, 'users'), where('bestRound', '>', 0), orderBy('bestRound', 'desc'), orderBy('bestScore', 'desc'), limit(n));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  }

  async getMyRank() {
    const me = await this.getMyRecord();
    if (!me || !me.bestRound) return null;
    const { collection, query, where, getCountFromServer } = this.F;
    const users = collection(this.db, 'users');
    // 내 순위 = (나보다 라운드가 높은 사람) + (같은 라운드에서 점수가 높은 사람) + 1
    const [higherRound, sameRoundHigher, total] = await Promise.all([
      getCountFromServer(query(users, where('bestRound', '>', me.bestRound))),
      getCountFromServer(query(users, where('bestRound', '==', me.bestRound), where('bestScore', '>', me.bestScore))),
      getCountFromServer(query(users, where('bestRound', '>', 0))),
    ]);
    return {
      rank: higherRound.data().count + sameRoundHigher.data().count + 1,
      total: total.data().count,
    };
  }
}

/** 설정이 있으면 Firebase, 없거나 초기화에 실패하면 로컬 모드 */
export async function createBackend() {
  if (firebaseEnabled) {
    const fb = new FirebaseBackend();
    try {
      await fb.init();
      return fb;
    } catch (e) {
      console.warn('[backend] Firebase 초기화 실패, 로컬 모드로 전환', e);
    }
  }
  const local = new LocalBackend();
  await local.init();
  return local;
}
