/**
 * GPU side of the voxel meshes: receives finished unit meshes (from the voxel worker) and uploads
 * them. Static units are 6.4 x 3.2 x 6.4 m, dynamic units 1.6 m cubes; every vertex is in world
 * space on grid planes and render entities never move or rotate (design doc §5.5).
 *
 * All units of one voxel frame are applied together inside the frame director, before any camera,
 * shadow or reflection pass renders, so every pass sees the same completed voxel frame.
 */

import {
    BoundingBox,
    Entity,
    Mesh,
    MeshInstance,
    PRIMITIVE_TRIANGLES,
    SHADERLANGUAGE_GLSL,
    StandardMaterial,
    Vec3
} from 'playcanvas';
import type { AppBase, Layer } from 'playcanvas';

import { GRID_SIZE } from '../voxels/grid.ts';
import type { MeshMode } from '../voxels/mesher.ts';
import { SURFACE_CLASS_COUNT } from '../voxels/palette.ts';
import { PARTICLE_UNIT_KEY } from '../workers/protocol.ts';
import type { ClassMesh, UnitMesh } from '../workers/protocol.ts';

import { VOXEL_LIT_DECLARATIONS_GLSL, VOXEL_LIT_MAIN_END_GLSL } from './shader-chunks.ts';

interface Unit {
    key: number;
    mode: MeshMode;
    /** Footprint (m), for hiding far units under built near tiles. */
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    entity: Entity;
    meshes: Mesh[];
    instances: MeshInstance[];
    caps: number[];
    quads: number;
    triangles: number;
    /** A dynamic unit: when it went empty (ms) and the voxel frame (-1: it has something in it). */
    emptySince: number;
    emptyFrame: number;
    /** Heights (m) of the vertices uploaded last (static units; tests check the box against them). */
    vMinY: number;
    vMaxY: number;
}

/**
 * How long an emptied dynamic unit is kept, hidden, before it is freed (ms, and at least two voxel
 * frames): something that moves back into it in that time reuses it. Freed at once, an idling ute's
 * units were made and freed 14 times a second (its exhaust and its jiggle crossing unit borders).
 */
export const DYNAMIC_EMPTY_MS = 2000;

export interface UploadStats {
    units: number;
    uploadMs: number;
}

export class VoxelRenderer {
    readonly materials: StandardMaterial[] = [];
    private readonly app: AppBase;
    private readonly layer: Layer;
    private readonly root = new Entity('VoxelMeshes');
    private readonly staticUnits = new Map<number, Unit>();
    private readonly dynUnits = new Map<number, Unit>();
    readonly last: UploadStats = { units: 0, uploadMs: 0 };
    /** Dynamic units created and destroyed so far (tests: churn where a body sits on a unit border). */
    readonly churn = { created: 0, destroyed: 0 };
    /** Mesh data uploaded so far (bytes: vertices and indices), and the static units' and the particle unit's shares. */
    readonly uploaded = { bytes: 0, staticBytes: 0, particleBytes: 0 };
    /** Voxel frames applied so far (the clock for freeing emptied dynamic units). */
    private frames = 0;
    private readonly emptyDyn = new Set<Unit>();
    /** Every uploaded vertex is checked against the grid on arrival (§7.4). */
    verifiedVertices = 0;
    misalignedVertices = 0;
    dynamicVisible = true;

    /** Cell size of the lattice this renderer draws (per-item sizes: one renderer per lattice). */
    readonly cellSize: number;

    /** The far lattice of a streamed level: no shadows, sunk one cell, hidden under near tiles. */
    readonly far: boolean;
    /** Far units are shown only where this says the near world is not built. */
    private staticFilter: ((minX: number, maxX: number, minZ: number, maxZ: number) => boolean) | null = null;

    /** The clock emptied units are timed on (ms; tests give their own). */
    private readonly now: () => number;

    constructor(app: AppBase, layer: Layer, cellSize = GRID_SIZE, far = false, now = () => performance.now()) {
        this.now = now;
        this.app = app;
        this.layer = layer;
        this.cellSize = cellSize;
        this.far = far;
        // sunk by one of its own cells (still on its lattice): where far and near meet, the coarse
        // ground stays under the fine one instead of poking through it
        if (far) this.root.setLocalPosition(0, -cellSize, 0);
        app.root.addChild(this.root);
        this.createMaterials();
        this.setGridFrame(0, far ? -cellSize : 0, 0, 0);
    }

    private createMaterials(): void {
        // surface classes: rough (timber, fur, grass), satin (mud, paint, plastic), metal
        const gloss = [0.2, 0.52, 0.66];
        const metal = [0, 0, 0.92];
        for (let c = 0; c < SURFACE_CLASS_COUNT; c++) {
            const m = new StandardMaterial();
            m.name = `voxel-${['rough', 'satin', 'metal'][c]}`;
            m.useMetalness = true;
            m.metalness = metal[c];
            m.gloss = gloss[c];
            m.diffuse.set(1, 1, 1);
            m.diffuseVertexColor = true;
            m.diffuseVertexColorChannel = 'rgb';
            m.vertexColorGamma = true;
            m.aoVertexColor = true;
            m.aoVertexColorChannel = 'a';
            m.shaderChunksVersion = '2.24';
            const chunks = m.getShaderChunks(SHADERLANGUAGE_GLSL);
            chunks.set('litUserDeclarationPS', VOXEL_LIT_DECLARATIONS_GLSL);
            chunks.set('litUserMainEndPS', VOXEL_LIT_MAIN_END_GLSL);
            m.setDefine('VOXEL_GRID', true);
            m.setDefine('WATER_CAUSTICS', true);
            // the grid overlay draws this lattice's own cells, in its root's frame (ADR 0011)
            m.setParameter('uVoxelGridInvCell', 1 / this.cellSize);
            m.update();
            this.materials.push(m);
        }
    }

    /** Uploads a batch of unit meshes (one voxel frame, or the initial static world). */
    apply(units: UnitMesh[]): UploadStats {
        const t0 = performance.now();
        for (const m of units) {
            const map = m.mode === 'static' ? this.staticUnits : this.dynUnits;
            let u = map.get(m.key);
            // a static unit that went empty (its tile left view, streamed levels) is dropped
            if (m.mode === 'static' && m.quads === 0) {
                if (u) this.destroyUnit(u);
                continue;
            }
            // a dynamic one that everything moving has left is hidden, and freed if it stays empty
            // (kept for good, these piled up wherever anything had ever moved, #105)
            if (m.quads === 0) {
                if (!u) continue;
                if (u.emptySince < 0) {
                    u.emptySince = this.now();
                    u.emptyFrame = this.frames;
                    this.emptyDyn.add(u);
                }
            } else if (u && u.emptySince >= 0) {
                u.emptySince = -1;
                this.emptyDyn.delete(u);
            }
            if (!u) {
                u = this.createUnit(m);
                map.set(m.key, u);
                if (m.mode === 'dynamic') this.churn.created++;
                if (m.mode === 'dynamic') u.entity.enabled = this.dynamicVisible;
                else if (this.staticFilter) u.entity.enabled = this.staticFilter(u.minX, u.maxX, u.minZ, u.maxZ);
            }
            if (m.boundsMinJ !== undefined && m.boundsSy !== undefined) this.setBounds(u, m);
            u.vMinY = Infinity;
            u.vMaxY = -Infinity;
            for (let c = 0; c < SURFACE_CLASS_COUNT; c++) this.upload(u, c, m.classes[c]);
            let bytes = 0;
            for (const c of m.classes)
                bytes += c.positions.byteLength + c.normals.byteLength + c.colors.byteLength + c.indices.byteLength;
            this.uploaded.bytes += bytes;
            if (m.mode === 'static') this.uploaded.staticBytes += bytes;
            if (m.mode === 'dynamic' && m.key === PARTICLE_UNIT_KEY) this.uploaded.particleBytes += bytes;
            u.quads = m.quads;
            u.triangles = m.classes.reduce((n, c) => n + c.indexCount / 3, 0);
        }
        this.frames++;
        const now = this.now();
        for (const u of this.emptyDyn)
            if (now - u.emptySince >= DYNAMIC_EMPTY_MS && this.frames - u.emptyFrame >= 2) this.destroyUnit(u);
        this.last.units = units.length;
        this.last.uploadMs = performance.now() - t0;
        return this.last;
    }

    /** Frees a unit: its entity, meshes and GPU buffers. */
    private destroyUnit(u: Unit): void {
        u.entity.destroy();
        (u.mode === 'static' ? this.staticUnits : this.dynUnits).delete(u.key);
        this.emptyDyn.delete(u);
        if (u.mode === 'dynamic') this.churn.destroyed++;
    }

    private createUnit(m: UnitMesh): Unit {
        const entity = new Entity(`${m.mode}-${Math.round(this.cellSize * 1000) / 10}cm-${m.minI},${m.minJ},${m.minK}`);
        // One mesh + instance per surface class, created once and assigned once: the render
        // component destroys previously assigned instances whenever its list is replaced.
        const cs = this.cellSize;
        const half = new Vec3((m.sx * cs) / 2, (m.sy * cs) / 2, (m.sz * cs) / 2);
        const center = new Vec3(m.minI * cs + half.x, m.minJ * cs + half.y, m.minK * cs + half.z);
        const meshes: Mesh[] = [];
        const instances: MeshInstance[] = [];
        const dynamic = m.mode === 'dynamic';
        for (let c = 0; c < SURFACE_CLASS_COUNT; c++) {
            const mesh = new Mesh(this.app.graphicsDevice);
            // Establish the full vertex format (position, normal, colour) before any instance
            // exists: the shader variant is chosen from the mesh's format, so an instance created
            // on a format-less mesh would compile without vertex colours.
            mesh.clear(dynamic, dynamic, INITIAL_CAPACITY, INITIAL_CAPACITY * 1.5);
            mesh.setPositions(ZERO3, 3, 3);
            mesh.setNormals(UP3, 3, 3);
            mesh.setColors32(ZERO4, 3);
            mesh.setIndices(TRI, 3);
            mesh.update(PRIMITIVE_TRIANGLES, false);
            mesh.aabb = new BoundingBox(center, half);
            const mi = new MeshInstance(mesh, this.materials[c]);
            mi.visible = false;
            meshes.push(mesh);
            instances.push(mi);
        }
        entity.addComponent('render', {
            meshInstances: instances,
            layers: [this.layer.id],
            castShadows: !this.far,
            receiveShadows: true
        });
        this.root.addChild(entity);
        return {
            key: m.key,
            mode: m.mode,
            minX: m.minI * cs,
            maxX: (m.minI + m.sx) * cs,
            minZ: m.minK * cs,
            maxZ: (m.minK + m.sz) * cs,
            entity,
            meshes,
            instances,
            caps: new Array(SURFACE_CLASS_COUNT).fill(INITIAL_CAPACITY),
            quads: 0,
            triangles: 0,
            emptySince: -1,
            emptyFrame: -1,
            vMinY: Infinity,
            vMaxY: -Infinity
        };
    }

    /** A static unit's box spans only the heights it has faces at (UnitMesh.boundsMinJ). */
    private setBounds(u: Unit, m: UnitMesh): void {
        const cs = this.cellSize;
        const half = new Vec3((m.sx * cs) / 2, (m.boundsSy! * cs) / 2, (m.sz * cs) / 2);
        const center = new Vec3(m.minI * cs + half.x, m.boundsMinJ! * cs + half.y, m.minK * cs + half.z);
        for (const mesh of u.meshes) mesh.aabb = new BoundingBox(center, half);
    }

    private upload(u: Unit, cls: number, b: ClassMesh): void {
        const mi = u.instances[cls];
        if (b.vertexCount === 0) {
            mi.visible = false;
            return;
        }
        // grid check on arrival: every coordinate must be a multiple of the cell size
        const p = b.positions;
        for (let v = 0; v < b.vertexCount * 3; v++) {
            const g = p[v] / this.cellSize;
            if (Math.abs(g - Math.round(g)) > 1e-3) this.misalignedVertices++;
        }
        for (let v = 1; v < b.vertexCount * 3; v += 3) {
            if (p[v] < u.vMinY) u.vMinY = p[v];
            if (p[v] > u.vMaxY) u.vMaxY = p[v];
        }
        this.verifiedVertices += b.vertexCount;
        const mesh = u.meshes[cls];
        if (b.vertexCount > u.caps[cls]) {
            // grow capacity: buffers are reused until it is exceeded
            const cap = Math.max(INITIAL_CAPACITY, Math.ceil(b.vertexCount * (u.mode === 'dynamic' ? 1.6 : 1.0)));
            mesh.clear(u.mode === 'dynamic', u.mode === 'dynamic', cap, Math.ceil(cap * 1.5));
            u.caps[cls] = cap;
        }
        mesh.setPositions(b.positions, 3, b.vertexCount);
        mesh.setNormals(b.normals, 3, b.vertexCount);
        mesh.setColors32(b.colors, b.vertexCount);
        mesh.setIndices(b.indices, b.indexCount);
        mesh.update(PRIMITIVE_TRIANGLES, false);
        mi.visible = true;
    }

    /** Keys of the dynamic units (tests). */
    dynamicKeys(): number[] {
        return [...this.dynUnits.keys()];
    }

    /** The particle unit (#161), if it is drawing: its triangles and its box's size (m). */
    particleUnit(): { triangles: number; size: [number, number, number] } | null {
        const u = this.dynUnits.get(PARTICLE_UNIT_KEY);
        if (!u || u.quads === 0) return null;
        const h = u.meshes[0].aabb.halfExtents;
        return { triangles: u.triangles, size: [h.x * 2, h.y * 2, h.z * 2] };
    }

    /**
     * Every static unit with faces (tests): its box's bottom and top as the renderer culls and fits
     * shadows to it, the heights of the vertices it draws (m).
     */
    staticBounds(): { far: boolean; boxMinY: number; boxMaxY: number; vMinY: number; vMaxY: number }[] {
        const out = [];
        for (const u of this.staticUnits.values()) {
            if (u.quads === 0 || !(u.vMaxY >= u.vMinY)) continue;
            const b = u.meshes[0].aabb;
            out.push({
                far: this.far,
                boxMinY: b.center.y - b.halfExtents.y,
                boxMaxY: b.center.y + b.halfExtents.y,
                vMinY: u.vMinY,
                vMaxY: u.vMaxY
            });
        }
        return out;
    }

    /** Shows a static unit only where `show` says so (re-evaluated now and for new units). */
    setStaticFilter(show: ((minX: number, maxX: number, minZ: number, maxZ: number) => boolean) | null): void {
        this.staticFilter = show;
        for (const u of this.staticUnits.values())
            u.entity.enabled = show ? show(u.minX, u.maxX, u.minZ, u.maxZ) : true;
    }

    /** Shows or hides everything this lattice draws ("Voxels: Off" hides every lattice). */
    setVisible(v: boolean): void {
        this.root.enabled = v;
    }

    get visible(): boolean {
        return this.root.enabled;
    }

    setDynamicVisible(v: boolean): void {
        this.dynamicVisible = v;
        for (const u of this.dynUnits.values()) u.entity.enabled = v;
    }

    totals(): {
        staticUnits: number;
        dynamicUnits: number;
        /** Dynamic units empty and waiting to be freed. */
        pendingEmpty: number;
        quads: number;
        quadsDynamic: number;
        triangles: number;
        drawables: number;
    } {
        let quads = 0;
        let quadsDynamic = 0;
        let triangles = 0;
        let drawables = 0;
        for (const u of this.staticUnits.values()) {
            if (!u.entity.enabled) continue;
            quads += u.quads;
            triangles += u.triangles;
            for (const m of u.instances) if (m.visible) drawables++;
        }
        for (const u of this.dynUnits.values()) {
            quadsDynamic += u.quads;
            triangles += u.triangles;
            for (const m of u.instances) if (m.visible) drawables++;
        }
        return {
            staticUnits: this.staticUnits.size,
            dynamicUnits: this.dynUnits.size,
            pendingEmpty: this.emptyDyn.size,
            quads: quads + quadsDynamic,
            quadsDynamic,
            triangles,
            drawables
        };
    }

    /**
     * Moves this lattice's meshes as one rigid body: a turn of `yaw` (radians, about Y) then a
     * shift. Only for a lane that draws nothing but your own first-person limbs, between voxel
     * frames (see VoxelClient.lockBody); the units themselves stay at identity.
     */
    setRootTransform(x: number, y: number, z: number, yaw: number): void {
        this.root.setLocalPosition(x, y, z);
        this.root.setLocalEulerAngles(0, (yaw * 180) / Math.PI, 0);
        this.setGridFrame(x, y, z, yaw);
    }

    /** The grid overlay's lattice frame: where this lane's root is moved to (shift, then yaw). */
    readonly gridFrame = new Float32Array(4);
    private setGridFrame(x: number, y: number, z: number, yaw: number): void {
        const f = this.gridFrame;
        f[0] = x;
        f[1] = y;
        f[2] = z;
        f[3] = yaw;
        for (const m of this.materials) m.setParameter('uVoxelGridFrame', f);
    }

    /**
     * What the grid overlay draws for this lattice, read back from its materials (tests): the
     * inverse cell size and the frame on every material, and where the lane's root is.
     */
    gridState(): { cell: number; invCell: number[]; frame: number[][]; root: number[] } {
        const read = (m: StandardMaterial, n: string) =>
            (m.getParameter(n) as { data?: number | Float32Array } | undefined)?.data;
        const p = this.root.getLocalPosition();
        const yaw = (this.root.getLocalEulerAngles().y * Math.PI) / 180;
        return {
            cell: this.cellSize,
            invCell: this.materials.map((m) => Number(read(m, 'uVoxelGridInvCell'))),
            frame: this.materials.map((m) => [...((read(m, 'uVoxelGridFrame') as Float32Array | undefined) ?? [])]),
            root: [p.x, p.y, p.z, yaw]
        };
    }

    /** Render units must stay at the origin with identity rotation. */
    unitsAtIdentity(): boolean {
        for (const u of [...this.dynUnits.values(), ...this.staticUnits.values()]) {
            const p = u.entity.getLocalPosition();
            const r = u.entity.getLocalRotation();
            if (p.x !== 0 || p.y !== 0 || p.z !== 0 || r.w !== 1) return false;
        }
        return true;
    }
}

const INITIAL_CAPACITY = 1024;
const ZERO3 = new Float32Array(9);
const UP3 = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]);
const ZERO4 = new Uint8Array(12);
const TRI = new Uint32Array([0, 1, 2]);
