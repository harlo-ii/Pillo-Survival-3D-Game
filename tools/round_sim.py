# 라운드 밸런스 시뮬레이션: 자동 플레이 봇으로 여러 판을 빠르게 돌려 라운드별 시간·레벨·피해 원인을 출력
# 사용: npm run build && npx vite preview --port 4190  →  python3 tools/round_sim.py 4
import asyncio, sys, json
from playwright.async_api import async_playwright
RUNS = int(sys.argv[1]) if len(sys.argv)>1 else 3
JS = """
window.__bot = () => {
  const g = __game, p = g.player, e = g.enemies;
  g.input.moveVector = () => {
    let fx=0, fz=0;
    for (let k=0;k<e.count;k++){ const i=e.ids[k]; const dx=p.pos.x-e.x[i], dz=p.pos.z-e.z[i]; const d2=dx*dx+dz*dz; if(d2<40){ const w=1.2/(d2+0.5); fx+=dx*w; fz+=dz*w; } }
    for (const pool of [g.bossBullets, g.enemyBullets]) for (let i=0;i<pool.cap;i++){ if(!pool.alive[i]) continue; const dx=p.pos.x-pool.x[i], dz=p.pos.z-pool.z[i]; const d2=dx*dx+dz*dz; if(d2<9){ fx+=dx*1.5/(d2+0.3); fz+=dz*1.5/(d2+0.3);} }
    const o = g.objective();
    if (o.kind==='altar'){ const dx=o.x-p.pos.x, dz=o.z-p.pos.z, d=Math.hypot(dx,dz)||1; fx+=dx/d*0.9; fz+=dz/d*0.9; }
    if (o.kind==='boss'){ const dx=p.pos.x-o.x, dz=p.pos.z-o.z, d=Math.hypot(dx,dz)||1; const want = d<9?1:d>13?-1:0; fx+=dx/d*want*1.2 + (-dz/d)*0.6; fz+=dz/d*want*1.2 + (dx/d)*0.6;
      if (g.boss.state==='teleCharge'||g.boss.state==='charge'){ const nx=-g.boss.dir.z, nz=g.boss.dir.x; const s=Math.sign(nx*dx+nz*dz)||1; fx+=nx*s*3; fz+=nz*s*3; } }
    for (const h of g.world.hazards){ const dx=p.pos.x-h.x, dz=p.pos.z-h.z; const d=Math.hypot(dx,dz); if(d<h.r+1.5){ fx+=dx/d*1.2; fz+=dz/d*1.2; } }
    const l=Math.hypot(fx,fz)||1; return {x:fx/l, z:fz/l};
  };
};
window.__sim = (steps) => {
  const g = __game; const log = [];
  for (let s=0;s<steps;s++){
    if (g.state==='levelup'){ const c=g.cards; let idx=c.findIndex(x=>x.kind==='weapon'); if(idx<0) idx=0; g.chooseCard(idx); }
    if (g.state==='roundclear'){ log.push({round:g.round, t:+g.roundLog.at(-1).time.toFixed(1), bossAt:+(g.roundLog.at(-1).bossAt||0).toFixed(1), hp:Math.round(g.player.hp), lvl:g.level, score:g.score}); g.nextRound(); }
    if (g.state!=='playing') break;
    g.update(1/60);
  }
  return {log, state:g.state, round:g.round, rt:+g.roundTime.toFixed(1), total:+g.time.toFixed(1), hp:Math.round(g.player.hp), lvl:g.level, score:g.score, boss: g.boss.active? Math.round(g.boss.hp)+'/'+g.boss.maxHp : (g.boss.spawned?'dead':'-'), enemies:g.enemies.count, by: JSON.stringify(Object.fromEntries(Object.entries(g.stats.damageBy).map(([k,v])=>[k,Math.round(v)])))};
};
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":400,"height":300})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://localhost:4190/"); await pg.wait_for_function("window.__game", timeout=60000)
        await pg.evaluate(JS)
        for r in range(RUNS):
            await pg.evaluate("__game.start(); __bot()")
            while True:
                st = await pg.evaluate("__sim(1800)")
                for l in st['log']: print("  CLEAR", l)
                if st['state']!='playing' and st['state']!='roundclear': break
                if st['total']>900: break
            print("RUN", r, "END", {k:st[k] for k in ['state','round','rt','total','hp','lvl','score','boss','enemies','by']})
        print("errors:", errs[:5])
        await b.close()
asyncio.run(main())
