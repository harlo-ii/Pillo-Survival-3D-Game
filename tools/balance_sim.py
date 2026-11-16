# 밸런스 시뮬레이션: 회피 봇이 한 판을 빠르게 돌려 레벨·처치·생존 시간을 출력한다.
# 사용: npm run build && npx vite preview --port 4173  →  python3 tools/balance_sim.py survive 3
import asyncio, sys, json
from playwright.async_api import async_playwright
MISSION = sys.argv[1] if len(sys.argv)>1 else "survive"
RUNS = int(sys.argv[2]) if len(sys.argv)>2 else 3
BOT = """
window.__bot = () => {
  const g = __game, p = g.player, e = g.enemies;
  g.input.moveVector = () => {
    let fx=0, fz=0;
    for (let k=0;k<e.count;k++){ const i=e.ids[k]; const dx=p.pos.x-e.x[i], dz=p.pos.z-e.z[i]; const d2=dx*dx+dz*dz; if(d2<64){ const w=1/(d2+0.5); fx+=dx*w; fz+=dz*w; } }
    if (g.boss.active){ const dx=p.pos.x-g.boss.pos.x, dz=p.pos.z-g.boss.pos.z; const d2=dx*dx+dz*dz; fx+=dx*8/(d2+1); fz+=dz*8/(d2+1); }
    const pk=g.pickups; let best=-1,bd=144; for(let i=0;i<pk.cap;i++){ if(!pk.alive[i]) continue; const d=(pk.x[i]-p.pos.x)**2+(pk.z[i]-p.pos.z)**2; if(d<bd){bd=d;best=i;} } if(best>=0){ const dx=pk.x[best]-p.pos.x, dz=pk.z[best]-p.pos.z, d=Math.sqrt(bd)||1; fx+=dx/d*0.35; fz+=dz/d*0.35; }
    // 중앙 쪽으로 약하게 + 위험지대 회피
    fx += -p.pos.x*0.002; fz += -p.pos.z*0.002;
    for (const h of g.world.hazards){ const dx=p.pos.x-h.x, dz=p.pos.z-h.z; const d=Math.hypot(dx,dz); if(d<h.r+2){ fx+=dx/d*0.5; fz+=dz/d*0.5; } }
    const l=Math.hypot(fx,fz)||1; return {x:fx/l, z:fz/l};
  };
};
window.__sim = (steps) => {
  const g = __game;
  for (let s=0;s<steps;s++){
    if (g.state==='levelup'){ const c=g.cards; let idx=c.findIndex(x=>x.kind==='weapon'); if(idx<0) idx=0; g.chooseCard(idx); }
    if (g.state!=='playing') break;
    g.update(1/60);
  }
  return {state:g.state, t:+g.time.toFixed(1), hp:Math.round(g.player.hp), lvl:g.level, kills:g.kills, enemies:g.enemies.count, gems:g.gemsCollected, w:JSON.stringify(g.weapons.owned), boss: g.boss.spawned ? Math.round(g.boss.hp) : null, dmg: JSON.stringify(Object.fromEntries(Object.entries(g.stats.damage).map(([k,v])=>[k,Math.round(v)])))};
};
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":640,"height":400})
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://localhost:4173/")
        await pg.wait_for_function("window.__game", timeout=60000)
        await pg.evaluate(BOT)
        for r in range(RUNS):
            await pg.evaluate(f"__game.start('{MISSION}'); __bot()")
            last=None
            while True:
                st = await pg.evaluate("__sim(1200)")
                if int(st['t'])%60 < 20: print("  ", st)
                if st['state']!='playing': break
                if st['t']>420: break
            print("RUN", r, "END", st)
        print("errors:", errs[:5])
        await b.close()
asyncio.run(main())
