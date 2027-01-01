/*
    DiepCustom - custom tank game server that shares diep.io's WebSocket protocol
    Copyright (C) 2022 ABCxFF (github.com/ABCxFF)

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published
    by the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program. If not, see <https://www.gnu.org/licenses/>
*/

import ArenaEntity from "../Native/Arena";

import Crasher from "../Entity/Shape/Crasher";
import Pentagon from "../Entity/Shape/Pentagon";
import Triangle from "../Entity/Shape/Triangle";
import Square from "../Entity/Shape/Square";
import AbstractShape from "../Entity/Shape/AbstractShape";

/**
 * Used to balance out shape count in the arena, as well
 * as determines where each type of shape spawns around the arena.
 */

export default class ShapeManager {
    /** Arena whose shapes are being managed */
    protected arena: ArenaEntity;
    /** Stores all shapes */
    protected shapes: AbstractShape[] = [];

    public constructor(arena: ArenaEntity) {
        this.arena = arena;
    }

    /**
     * Spawns a shape in a random location on the map.
     * Determines shape type by the random position chosen.
     */
    protected spawnShape(): AbstractShape {
        const {x, y} = this.arena.findSpawnLocation();
        const shape = this.shapeForLocation(x, y);

        shape.positionData.values.x = x;
        shape.positionData.values.y = y;
        shape.relationsData.values.owner = shape.relationsData.values.team = this.arena;
        shape.scoreReward *= this.arena.shapeScoreRewardMultiplier;

        return shape;
    }

    /** Returns the shape to spawn at the given location. */
    protected shapeForLocation(x: number, y: number): AbstractShape {
        const rightX = this.arena.arenaData.values.rightX;
        const leftX = this.arena.arenaData.values.leftX;

        if (Math.max(x, y) < rightX / 10 && Math.min(x, y) > leftX / 10) {
            // Pentagon Nest
            return new Pentagon(this.arena.game, Math.random() <= this.alphaPentagonChance);
        }

        if (Math.max(x, y) < rightX / 5 && Math.min(x, y) > leftX / 5) {
            // Crasher Zone
            return new Crasher(this.arena.game, Math.random() < this.bigCrasherChance);
        }

        // Fields of Shapes
        const rand = Math.random();
        if (rand < this.pentagonChance) return new Pentagon(this.arena.game);

        if (rand < this.triangleChance) { // < 16%
            return new Triangle(this.arena.game);
        }

        // if rand < 80%
        return new Square(this.arena.game);
    }

    /** Kills all shapes in the arena */
    public killAll() {
        for(let i = 0; i < this.shapes.length; ++i) {
            this.shapes[i]?.delete();
        }
        this.shapes.length = 0;
    }

    protected get wantedShapes() {
        return 1000;
    }

    /** The chance a pentagon nest spawn is an alpha pentagon. */
    protected get alphaPentagonChance() {
        return 0.05;
    }

    /** The chance a crasher spawn is a big crasher. */
    protected get bigCrasherChance() {
        return 0.2;
    }

    /** The chance a field shape spawn is a pentagon. */
    protected get pentagonChance() {
        return 0.04;
    }

    /** The chance a field shape spawn is a triangle. */
    protected get triangleChance() {
        return 0.20;
    }

    public tick() {
        const wantedShapes = this.wantedShapes;

        for (let i = wantedShapes; i --> 0;) {
            const shape = this.shapes[i];
            // Alternatively, Entity.exists(shape), though this is probably faster
            if (!shape || shape.hash === 0) this.shapes[i] = this.spawnShape();
        }

        for (let i = this.shapes.length; i --> wantedShapes;) {
            const shape = this.shapes[i];
            if (shape && shape.hash !== 0) shape.delete();
            this.shapes.pop();
        }
    }
}
