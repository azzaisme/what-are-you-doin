/**
 * The water's planar cameras share the main camera's sun shadows (#24, src/render/water-shadows.ts).
 * The hook relies on engine internals, so it is pinned to an engine minor version and falls back to
 * the engine default when anything it needs is missing. The browser test (smoke.spec.ts, "the water
 * cameras draw no shadow pass") checks it on the real renderer.
 */
import { AppBase, AppOptions, Light, NullGraphicsDevice, RenderComponentSystem, version } from 'playcanvas';
import type { Camera, LightComponent } from 'playcanvas';
import { afterEach, describe, expect, it } from 'vitest';

import { ENGINE_MINOR, shareWaterShadows } from '../../src/render/water-shadows.ts';
import type { WaterCameras, WaterShadows } from '../../src/render/water-shadows.ts';

/** A camera stand-in: only its identity matters to the hook. */
const cam = (name: string) => ({ name }) as unknown as Camera;

class FakeLight {
    /** The shadow map (null once the engine destroys it, until the next shadow pass makes it). */
    _shadowMap: unknown = {};
    getRenderData(camera: Camera | null, face: number) {
        return { camera, face };
    }
}

/** Every install, disposed after each test (the hook patches the light's prototype). */
const installs: WaterShadows[] = [];
afterEach(() => {
    for (const w of installs.splice(0)) w.dispose();
});

function rig(version = `${ENGINE_MINOR}2`) {
    const light = new FakeLight();
    const main = cam('main');
    const reflection = cam('reflection');
    const refraction = cam('refraction');
    const other = cam('player 2');
    const culler = {
        cameraDirShadowLights: new Map<Camera, unknown>(),
        collectDirectionalShadowLights(this: { cameraDirShadowLights: Map<Camera, unknown> }) {
            // the engine adds every camera that renders a layer the sun lights, and makes the sun's
            // shadow map if it has none (2.24: prepareShadowMap from the collect)
            this.cameraDirShadowLights.clear();
            for (const c of [reflection, refraction, main, other]) this.cameraDirShadowLights.set(c, ['sun']);
            light._shadowMap ??= { blank: true };
        }
    };
    const app = { renderer: { culler } } as unknown as AppBase;
    const sun = { light } as unknown as LightComponent;
    const water: WaterCameras = {
        cameraEntity: { camera: { camera: main } },
        _reflectionEntity: { camera: { camera: reflection } },
        _refractionEntity: { camera: { camera: refraction } }
    };
    const logs: string[] = [];
    const rig = { active: true };
    // the engine's own, before the install
    const engineCollect = culler.collectDirectionalShadowLights;
    const ws = shareWaterShadows(app, [water], sun, { version, log: (m) => logs.push(m), active: () => rig.active });
    installs.push(ws);
    return Object.assign(rig, {
        engineCollect,
        ws,
        app,
        sun,
        culler,
        light,
        water,
        main,
        reflection,
        refraction,
        other,
        logs
    });
}

describe('the water cameras share the main camera’s sun shadows (#24)', () => {
    it('the water cameras get no shadow pass, and sample the camera they mirror; every other camera keeps its own', () => {
        const r = rig();
        expect(r.ws.installed).toBe(true);
        expect(r.logs).toEqual([]);
        r.culler.collectDirectionalShadowLights({});
        expect([...r.culler.cameraDirShadowLights.keys()]).toEqual([r.main, r.other]);
        expect(r.light.getRenderData(r.reflection, 1)).toEqual({ camera: r.main, face: 1 });
        expect(r.light.getRenderData(r.refraction, 2)).toEqual({ camera: r.main, face: 2 });
        expect(r.light.getRenderData(r.other, 0)).toEqual({ camera: r.other, face: 0 });
        expect(r.light.getRenderData(null, 0)).toEqual({ camera: null, face: 0 });
    });

    it('follows the water when it makes new cameras (reflection or refraction switched)', () => {
        const r = rig();
        const again = cam('new reflection');
        r.water._reflectionEntity = { camera: { camera: again } };
        r.water._refractionEntity = null;
        r.culler.collectDirectionalShadowLights({});
        // the new reflection camera is dropped; the old refraction camera (gone from the water) is not
        expect(r.culler.cameraDirShadowLights.has(again)).toBe(false);
        expect(r.culler.cameraDirShadowLights.has(r.refraction)).toBe(true);
        expect(r.light.getRenderData(again, 0)).toEqual({ camera: r.main, face: 0 });
    });

    it('switched off, the engine default: every camera its own shadow pass and data', () => {
        const r = rig();
        r.ws.enabled = false;
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(4);
        expect(r.light.getRenderData(r.reflection, 0)).toEqual({ camera: r.reflection, face: 0 });
        r.ws.enabled = true;
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(2);
    });

    it('with more than one view (not active) every camera keeps its own pass and data: the shadow map is the light’s, so the water would sample another view’s', () => {
        const r = rig();
        r.active = false;
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(4);
        expect(r.light.getRenderData(r.reflection, 0)).toEqual({ camera: r.reflection, face: 0 });
        r.active = true;
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(2);
    });

    it('a frame that begins with the shadow map destroyed (cascades, resolution changed): the water cameras draw their own, then share again', () => {
        const r = rig();
        r.light._shadowMap = null;
        r.culler.collectDirectionalShadowLights({});
        // the collect made a new, blank map, as the engine does: this frame still is not shared
        expect(r.light._shadowMap).toEqual({ blank: true });
        expect(r.culler.cameraDirShadowLights.has(r.reflection)).toBe(true);
        expect(r.light.getRenderData(r.reflection, 0)).toEqual({ camera: r.reflection, face: 0 });
        // the next frame begins with the map the passes drew
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.has(r.reflection)).toBe(false);
        expect(r.light.getRenderData(r.reflection, 0)).toEqual({ camera: r.main, face: 0 });
    });

    it('only the sun’s render data is mapped: another light seen by the water camera keeps its own', () => {
        const r = rig();
        r.culler.collectDirectionalShadowLights({});
        const lamp = new FakeLight();
        expect(lamp.getRenderData(r.reflection, 0)).toEqual({ camera: r.reflection, face: 0 });
    });

    it('installs once: a second install is refused and stacks nothing; dispose restores the engine’s own', () => {
        const engineGet = FakeLight.prototype.getRenderData;
        const r = rig();
        const protoGet = FakeLight.prototype.getRenderData;
        expect(protoGet).not.toBe(engineGet);
        const logs: string[] = [];
        const again = shareWaterShadows(r.app, [r.water], r.sun, {
            version: `${ENGINE_MINOR}2`,
            log: (m) => logs.push(m)
        });
        expect(again.installed).toBe(false);
        expect(logs).toEqual([expect.stringContaining('already installed')]);
        expect(FakeLight.prototype.getRenderData).toBe(protoGet);
        r.ws.dispose();
        expect(FakeLight.prototype.getRenderData).toBe(engineGet);
        expect(r.culler.collectDirectionalShadowLights).toBe(r.engineCollect);
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(4);
        expect(r.light.getRenderData(r.reflection, 0)).toEqual({ camera: r.reflection, face: 0 });
        // and a new install works after it
        const third = shareWaterShadows(r.app, [r.water], r.sun, { version: `${ENGINE_MINOR}2` });
        installs.push(third);
        expect(third.installed).toBe(true);
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(2);
    });

    it('on another engine minor version it keeps the engine default and says so once', () => {
        const r = rig('2.25.0');
        expect(r.ws.installed).toBe(false);
        expect(r.logs).toHaveLength(1);
        expect(r.logs[0]).toContain('2.25.0');
        r.culler.collectDirectionalShadowLights({});
        expect(r.culler.cameraDirShadowLights.size).toBe(4);
        expect(r.light.getRenderData(r.reflection, 0)).toEqual({ camera: r.reflection, face: 0 });
    });

    it('with an internal missing it keeps the engine default and says which', () => {
        const logs: string[] = [];
        const sun = { light: new FakeLight() } as unknown as LightComponent;
        const water: WaterCameras = { cameraEntity: null, _reflectionEntity: null, _refractionEntity: null };
        const v = `${ENGINE_MINOR}0`;
        const opts = { version: v, log: (m: string) => logs.push(m) };
        const noCuller = shareWaterShadows({ renderer: {} } as unknown as AppBase, [water], sun, opts);
        expect(noCuller.installed).toBe(false);
        const culler = { cameraDirShadowLights: new Map(), collectDirectionalShadowLights: () => undefined };
        const app = { renderer: { culler } } as unknown as AppBase;
        const noLight = shareWaterShadows(app, [water], { light: {} } as unknown as LightComponent, opts);
        expect(noLight.installed).toBe(false);
        const noFields = shareWaterShadows(app, [{} as WaterCameras], sun, opts);
        expect(noFields.installed).toBe(false);
        expect(logs).toHaveLength(3);
        expect(logs[0]).toContain('culler');
        expect(logs[1]).toContain('getRenderData');
        expect(logs[2]).toContain('_reflectionEntity');
    });

    it('the installed engine is the verified minor version, with the internals the hook uses (an upgrade fails here first)', () => {
        expect(version.startsWith(ENGINE_MINOR), `engine ${version}: re-verify src/render/water-shadows.ts`).toBe(true);
        expect(typeof (Light.prototype as unknown as { getRenderData?: unknown }).getRenderData).toBe('function');
        const canvas = {
            width: 64,
            height: 64,
            style: {},
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 64, height: 64 })
        } as unknown as HTMLCanvasElement;
        const app = new AppBase(canvas);
        const o = new AppOptions();
        o.graphicsDevice = new NullGraphicsDevice(canvas);
        o.componentSystems = [RenderComponentSystem];
        app.init(o);
        const culler = (app as unknown as { renderer: { culler: Record<string, unknown> } }).renderer.culler;
        expect(typeof culler.collectDirectionalShadowLights).toBe('function');
        expect(culler.cameraDirShadowLights).toBeInstanceOf(Map);
    });
});
