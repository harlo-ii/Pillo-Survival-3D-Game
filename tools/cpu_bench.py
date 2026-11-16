# 최적화 전/후 update() CPU 비용 비교 (GPU와 무관). 사용: vite preview 실행 후 python3 tools/cpu_bench.py
import asyncio, json
from playwright.async_api import async_playwright
JS = """(()=>{const g=__game; g.start('survive'); g.invincible=true; g.benchmark={count:300,mixT:300};
 for(let s=0;s<120;s++) g.update(1/60);
 const t0=performance.now(); let checks=0; for(let s=0;s<600;s++){ g.update(1/60); checks+=g.enemies.collisionChecks; if(g.state!=='playing') g.state='playing'; }
 const ms=(performance.now()-t0)/600; return {updateMs:+ms.toFixed(3), checksPerStep:Math.round(checks/600), enemies:g.enemies.count};})()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        for mode,q in [("optimized",""),("naive","?naive=1")]:
            pg = await b.new_page(viewport={"width":320,"height":200})
            await pg.goto("http://localhost:4173/"+q); await pg.wait_for_function("window.__game", timeout=60000)
            r=[await pg.evaluate(JS) for _ in range(3)]
            print(mode, r)
            await pg.close()
        await b.close()
asyncio.run(main())
