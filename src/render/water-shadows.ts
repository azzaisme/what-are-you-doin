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
 * The light's shadow map, matrix palette and cascade distances belong to the light, not the camera:
 * a camera samples whatever the last shadow pass before it left there. So sharing is only right
 * when the camera the water mirrors is the only one drawing the sun's shadows. It is off:
 * - while `active()` says no (main.ts: with more than one view, where each player's camera draws
 *   its own cascades, the water would sample another player's);
 * - for a frame that starts with the light having no shadow map (a cascade count, resolution or
 *   shadow type change destroys it; the culler makes a new, blank one while it collects the frame's
 *   shadow cameras, and only the main camera's pass, after the water's views, would draw it): that
 *   frame the water's cameras draw their own, as in the engine default. So the map is read before
 *   the engine's collect runs.
 *
 * It relies on PlayCanvas internals, checked at install against ENGINE_MINOR:
 * - AppBase.renderer.culler: collectDirectionalShadowLights(comp) and the Map
 *   cameraDirShadowLights (camera -> lights) it fills, from which each camera's shadow passes are
 *   built;
 * - Light.getRenderData(camera, face), the per-camera shadow data the forward pass samples with,
 *   and Light._shadowMap (null once destroyed, until the culler's collect makes it again);
 * - the Water script instance's cameraEntity, _reflectionEntity and _refractionEntity.
 * On another engine minor version, or if any of these is missing, it logs once and leaves the
 * engine's default (each camera its own shadows): slower, never broken. AN ENGINE UPGRADE MUST
 * RE-VERIFY THIS HOOK (ADR 0003, addendum) and then move ENGINE_MINOR.
 *
 * The Light prototype is patched, so the hook is installed once at a time: a second install is
 * refused (logged) until the first is disposed.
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
    _shadowMap: unknown;
}

export interface WaterShadows {
    /** Whether the hook is in place (false: the engine default, see `reason`). */
    readonly installed: boolean;
    readonly reason: string;
    /** Sharing on (the default) or off (the engine default, for tests and debugging). */
    enabled: boolean;
    /** Removes the hook: the engine default again, and another install allowed. */
    dispose(): void;
}

export interface WaterShadowsOptions {
    /** The engine version (tests give their own). */
    version?: string;
    /** Reports a fallback or a refused install, once. */
    log?: (msg: string) => void;
    /** Whether sharing may apply this frame (main.ts: one view only). */
    active?: () => boolean;
}

/** The install in place, if any (the Light prototype is global). */
let current: WaterShadows | null = null;

/** Installs the hook for `waters` (each Water script instance) lit by `sun`. */
export function shareWaterShadows(
    app: AppBase,
    waters: readonly WaterCameras[],
    sun: LightComponent,
    { version = engineVersion, log = (m) => console.warn(m), active = () => true }: WaterShadowsOptions = {}
): WaterShadows {
    const fail = (reason: string): WaterShadows => {
        log(`Water shadows: the engine default is kept (${reason})`);
        return { installed: false, reason, enabled: false, dispose: () => undefined };
    };
    if (current) return fail('already installed: dispose the first install');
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
    if (!light || !proto || typeof proto.getRenderData !== 'function' || !('_shadowMap' in light))
        return fail('no Light.getRenderData / _shadowMap');
    if (waters.some((w) => !('_reflectionEntity' in w) || !('_refractionEntity' in w) || !('cameraEntity' in w)))
        return fail('no Water _reflectionEntity / _refractionEntity / cameraEntity');

    const lit = light as LightInternals;
    // each planar camera -> the camera it mirrors, rebuilt every frame (the water recreates its
    // cameras when reflection or refraction is switched)
    const mirrors = new Map<Camera, Camera>();
    const refresh = (hadMap: boolean) => {
        mirrors.clear();
        // off: switched off, not active (several views), or the frame began with no shadow map
        if (!state.enabled || !active() || !hadMap) return;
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
    const own = Object.prototype.hasOwnProperty.call(c, 'collectDirectionalShadowLights');
    const original = c.collectDirectionalShadowLights;
    const collect = original.bind(c);
    c.collectDirectionalShadowLights = (comp: unknown) => {
        // before the engine's collect, which makes a missing map again (blank until a pass draws it)
        const hadMap = !!lit._shadowMap;
        collect(comp);
        refresh(hadMap);
        for (const cam of mirrors.keys()) c.cameraDirShadowLights.delete(cam);
    };
    const getRenderData = proto.getRenderData;
    proto.getRenderData = function (this: unknown, camera: Camera | null, face: number) {
        const to = this === lit && camera ? mirrors.get(camera) : undefined;
        return getRenderData.call(this, to ?? camera, face);
    };
    const state: WaterShadows = {
        installed: true,
        reason: '',
        enabled: true,
        dispose() {
            if (current !== state) return;
            if (own) c.collectDirectionalShadowLights = original;
            else delete (c as Partial<Culler>).collectDirectionalShadowLights;
            proto.getRenderData = getRenderData;
            mirrors.clear();
            current = null;
        }
    };
    current = state;
    return state;
}
