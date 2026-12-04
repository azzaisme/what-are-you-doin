/**
 * The water's planar cameras share the main camera's sun shadows (#24).
 *
 * The engine Water script renders the scene again from a mirrored camera (the reflection) and, on
 * High, from one under the surface (the refraction). PlayCanvas renders a directional light's
 * shadow cascades for every camera that renders a layer the light lights, fitted to that camera,
 * so the sun's cascades were drawn three times a frame: in the Valley at High about half of all
 * draw calls and 10-15 M triangles (docs/progress.md, "The water cameras share the sun's shadows").
 *
 * Here the planar cameras get no shadow pass of their own, and sample the cascades of the camera
 * they mirror (the water's cameraEntity). They render before it, so they sample its shadow map from
 * the frame before; the pixel gate shows at most 4 levels on the water's reflection.
 *
 * It relies on PlayCanvas internals, checked at install against ENGINE_MINOR:
 * - AppBase.renderer.culler: collectDirectionalShadowLights(comp) and the Map
 *   cameraDirShadowLights (camera -> lights) it fills, from which each camera's shadow passes are
 *   built;
 * - Light.getRenderData(camera, face), the per-camera shadow data the forward pass samples with;
 * - the Water script instance's cameraEntity, _reflectionEntity and _refractionEntity.
 * On another engine minor version, or if any of these is missing, it logs once and leaves the
 * engine's default (each camera its own shadows): slower, never broken. AN ENGINE UPGRADE MUST
 * RE-VERIFY THIS HOOK (ADR 0003, addendum) and then move ENGINE_MINOR.
 */
import { version as engineVersion } from 'playcanvas';
import type { AppBase, Camera, LightComponent } from 'playcanvas';

/** The engine minor version this hook was verified against. */
export const ENGINE_MINOR = '2.24.';

/** The parts of a Water script instance read here (engine-internal fields included). */
export interface WaterCameras {
    cameraEntity: { camera?: { camera: Camera } | null } | null;
    _reflectionEntity?: { camera?: { camera: Camera } | null } | null;
    _refractionEntity?: { camera?: { camera: Camera } | null } | null;
}

interface Culler {
    cameraDirShadowLights: Map<Camera, unknown>;
    collectDirectionalShadowLights(comp: unknown): void;
}

interface LightInternals {
    getRenderData(camera: Camera | null, face: number): unknown;
}

export interface WaterShadows {
    /** Whether the hook is in place (false: the engine default, see `reason`). */
    readonly installed: boolean;
    readonly reason: string;
    /** Sharing on (the default) or off (the engine default, for tests and debugging). */
    enabled: boolean;
}

/**
 * Installs the hook for `waters` (each Water script instance) lit by `sun`. `version` is the
 * engine version (tests give their own); `log` reports a fallback once.
 */
export function shareWaterShadows(
    app: AppBase,
    waters: readonly WaterCameras[],
    sun: LightComponent,
    version: string = engineVersion,
    log: (msg: string) => void = (m) => console.warn(m)
): WaterShadows {
    const fail = (reason: string): WaterShadows => {
        log(`Water shadows: the engine default is kept (${reason})`);
        return { installed: false, reason, enabled: false };
    };
    if (!version.startsWith(ENGINE_MINOR)) return fail(`engine ${version}, verified on ${ENGINE_MINOR}x`);
    const culler = (app as unknown as { renderer?: { culler?: Partial<Culler> } }).renderer?.culler;
    if (
        !culler ||
        typeof culler.collectDirectionalShadowLights !== 'function' ||
        !(culler.cameraDirShadowLights instanceof Map)
    )
        return fail('no renderer.culler.collectDirectionalShadowLights / cameraDirShadowLights');
    const light = (sun as unknown as { light?: Partial<LightInternals> }).light;
    const proto = light ? (Object.getPrototypeOf(light) as Partial<LightInternals>) : null;
    if (!proto || typeof proto.getRenderData !== 'function') return fail('no Light.getRenderData');
    if (waters.some((w) => !('_reflectionEntity' in w) || !('_refractionEntity' in w) || !('cameraEntity' in w)))
        return fail('no Water _reflectionEntity / _refractionEntity / cameraEntity');

    const state: WaterShadows = { installed: true, reason: '', enabled: true };
    // each planar camera -> the camera it mirrors, rebuilt every frame (the water recreates its
    // cameras when reflection or refraction is switched)
    const mirrors = new Map<Camera, Camera>();
    const refresh = () => {
        mirrors.clear();
        if (!state.enabled) return;
        for (const w of waters) {
            const main = w.cameraEntity?.camera?.camera;
            if (!main) continue;
            for (const e of [w._reflectionEntity, w._refractionEntity]) {
                const c = e?.camera?.camera;
                if (c) mirrors.set(c, main);
            }
        }
    };
    const c = culler as Culler;
    const collect = c.collectDirectionalShadowLights.bind(c);
    c.collectDirectionalShadowLights = (comp: unknown) => {
        collect(comp);
        refresh();
        for (const cam of mirrors.keys()) c.cameraDirShadowLights.delete(cam);
    };
    const getRenderData = proto.getRenderData;
    proto.getRenderData = function (this: unknown, camera: Camera | null, face: number) {
        return getRenderData.call(this, (camera && mirrors.get(camera)) ?? camera, face);
    };
    return state;
}
