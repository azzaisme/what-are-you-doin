/**
 * PROTOTYPE (not for merge as is): the water's planar cameras (reflection, refraction) and the
 * sun's shadows. By default the engine renders the sun's shadow cascades again for every camera
 * that renders a layer the sun lights, so the two water cameras draw them twice more each frame.
 *
 * - 'main': the planar cameras render no shadow pass and sample the main camera's cascades.
 * - 'none': the planar cameras render no shadow pass and draw the sun without shadows.
 * - 'off': engine default.
 *
 * Relies on PlayCanvas 2.24 internals: AppBase.renderer.culler.collectDirectionalShadowLights and
 * cameraDirShadowLights, Light.getRenderData, and the light slot uniforms' _dispatchDirectional.
 */
import type { AppBase, Camera, CameraComponent, LightComponent } from 'playcanvas';

export type PlanarShadowMode = 'off' | 'main' | 'none';

const PLANAR = /:Water(Reflection|Refraction)$/;

type Internals = {
    renderer: {
        culler: {
            cameraDirShadowLights: Map<Camera, unknown>;
            collectDirectionalShadowLights(comp: unknown): void;
        };
        _lightSlotUniforms: { _dispatchDirectional(light: unknown, camera: Camera): void }[];
    };
};

export function installPlanarShadows(
    app: AppBase,
    mainCamera: CameraComponent,
    sun: LightComponent,
    mode: PlanarShadowMode
): void {
    if (mode === 'off') return;
    const r = (app as unknown as Internals).renderer;
    const isPlanar = (c: Camera | null | undefined) =>
        !!c && PLANAR.test((c as unknown as { node?: { name: string } }).node?.name ?? '');
    const culler = r.culler;
    const collect = culler.collectDirectionalShadowLights.bind(culler);
    culler.collectDirectionalShadowLights = (comp: unknown) => {
        collect(comp);
        for (const cam of [...culler.cameraDirShadowLights.keys()])
            if (isPlanar(cam)) culler.cameraDirShadowLights.delete(cam);
    };
    const light = (sun as unknown as { light: { getRenderData(camera: Camera | null, face: number): unknown } }).light;
    if (mode === 'main') {
        const get = light.getRenderData.bind(light);
        light.getRenderData = (camera: Camera | null, face: number) =>
            get(isPlanar(camera) ? mainCamera.camera : camera, face);
    } else {
        let patched = false;
        app.on('frameend', () => {
            if (patched || !r._lightSlotUniforms[0]) return;
            patched = true;
            const proto = Object.getPrototypeOf(r._lightSlotUniforms[0]) as {
                _dispatchDirectional(
                    this: { shadowIntensity: { setValue(v: number): void } },
                    l: unknown,
                    c: Camera
                ): void;
            };
            const dispatch = proto._dispatchDirectional;
            proto._dispatchDirectional = function (l, c) {
                dispatch.call(this, l, c);
                if (l === light && isPlanar(c)) this.shadowIntensity.setValue(0);
            };
        });
    }
}
