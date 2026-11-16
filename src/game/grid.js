// 공간 그리드 (F-04, F-18) — 매 스텝 카운팅 정렬로 재구성, 할당 없음.
export class SpatialGrid {
  constructor(half, cell, capacity) {
    this.half = half;
    this.cell = cell;
    this.dim = Math.ceil((half * 2) / cell) + 1;
    const cells = this.dim * this.dim;
    this.cellStart = new Int32Array(cells + 1);
    this.cellCount = new Int32Array(cells);
    this.items = new Int32Array(capacity);
    this.itemCell = new Int32Array(capacity);
    this.queryCount = 0; // 성능 패널용: 스텝당 검사한 후보 수
  }

  cellOf(x, z) {
    let cx = Math.floor((x + this.half) / this.cell);
    let cz = Math.floor((z + this.half) / this.cell);
    if (cx < 0) cx = 0; else if (cx >= this.dim) cx = this.dim - 1;
    if (cz < 0) cz = 0; else if (cz >= this.dim) cz = this.dim - 1;
    return cz * this.dim + cx;
  }

  /** ids: 살아있는 개체 인덱스 배열, n: 개수, xs/zs: 좌표 배열 */
  rebuild(ids, n, xs, zs) {
    const { cellCount, cellStart, items, itemCell } = this;
    cellCount.fill(0);
    for (let k = 0; k < n; k++) {
      const i = ids[k];
      const c = this.cellOf(xs[i], zs[i]);
      itemCell[k] = c;
      cellCount[c]++;
    }
    let sum = 0;
    for (let c = 0; c < cellCount.length; c++) {
      cellStart[c] = sum;
      sum += cellCount[c];
      cellCount[c] = 0;
    }
    cellStart[cellCount.length] = sum;
    for (let k = 0; k < n; k++) {
      const c = itemCell[k];
      items[cellStart[c] + cellCount[c]++] = ids[k];
    }
    this.queryCount = 0;
  }

  /** (x,z) 반경 r 안에 걸칠 수 있는 셀의 모든 개체에 대해 fn(i) 호출. fn이 true를 반환하면 중단. */
  query(x, z, r, fn) {
    const { half, cell, dim, cellStart, items } = this;
    const x0 = Math.max(0, Math.floor((x - r + half) / cell));
    const x1 = Math.min(dim - 1, Math.floor((x + r + half) / cell));
    const z0 = Math.max(0, Math.floor((z - r + half) / cell));
    const z1 = Math.min(dim - 1, Math.floor((z + r + half) / cell));
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = cz * dim + cx;
        const end = cellStart[c + 1];
        for (let k = cellStart[c]; k < end; k++) {
          this.queryCount++;
          if (fn(items[k])) return;
        }
      }
    }
  }
}

/** 정적 장애물용 그리드 — 셀마다 장애물 인덱스 목록 */
export class StaticGrid {
  constructor(half, cell) {
    this.half = half;
    this.cell = cell;
    this.dim = Math.ceil((half * 2) / cell) + 1;
    this.cells = Array.from({ length: this.dim * this.dim }, () => []);
  }

  insert(idx, x, z, r) {
    const { half, cell, dim } = this;
    const x0 = Math.max(0, Math.floor((x - r + half) / cell));
    const x1 = Math.min(dim - 1, Math.floor((x + r + half) / cell));
    const z0 = Math.max(0, Math.floor((z - r + half) / cell));
    const z1 = Math.min(dim - 1, Math.floor((z + r + half) / cell));
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) this.cells[cz * dim + cx].push(idx);
  }

  at(x, z) {
    let cx = Math.floor((x + this.half) / this.cell);
    let cz = Math.floor((z + this.half) / this.cell);
    if (cx < 0 || cz < 0 || cx >= this.dim || cz >= this.dim) return EMPTY;
    return this.cells[cz * this.dim + cx];
  }
}
const EMPTY = [];
