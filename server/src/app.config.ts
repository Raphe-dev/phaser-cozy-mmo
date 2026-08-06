import {
    defineServer,
    defineRoom,
    monitor,
    playground,
    createRouter,
    createEndpoint,
} from "colyseus";

/**
 * Import your Room files
 */
import { MyRoom } from "./rooms/MyRoom.js";
import { FarmRoom } from "./rooms/FarmRoom.js";
import { ZoneRoom } from "./rooms/ZoneRoom.js";
import { connectDB } from "./db.js";
import { FarmRoomRegistry } from "./managers/FarmRoomRegistry.js";
import { FarmManager } from "./managers/FarmManager.js";

// Connect to MongoDB
connectDB();

const server = defineServer({
    /**
     * Define your room handlers:
     */
    rooms: {
        my_room:     defineRoom(MyRoom),
        farm:        defineRoom(FarmRoom),
        zone_forest: defineRoom(ZoneRoom),
        zone_beach:  defineRoom(ZoneRoom),
        zone_mines:  defineRoom(ZoneRoom),
    },

    /**
     * Experimental: Define API routes. Built-in integration with the "playground" and SDK.
     * 
     * Usage from SDK: 
     *   client.http.get("/api/hello").then((response) => {})
     * 
     */
    routes: createRouter({
        api_hello: createEndpoint("/api/hello", { method: "GET", }, async (ctx) => {
            return { message: "Hello World" }
        })
    }),

    /**
     * Bind your custom express routes here:
     * Read more: https://expressjs.com/en/starter/basic-routing.html
     */
    express: (app) => {
        app.get("/hi", (req, res) => {
            res.send("It's time to kick ass and chew bubblegum!");
        });

        /**
         * Lookup live farm roomId by ownerId (username/userId).
         * Used so visitors join the same instance as the owner without
         * relying on Colyseus joinOrCreate filters.
         */
        app.get("/api/farm-room", (req, res) => {
            const ownerId = String(req.query.ownerId ?? "").trim();
            if (!ownerId) {
                res.status(400).json({ error: "ownerId required" });
                return;
            }
            const roomId = FarmRoomRegistry.getRoomId(ownerId);
            if (!roomId) {
                res.status(404).json({ error: "no live farm", ownerId });
                return;
            }
            res.json({ ownerId, roomId });
        });

        /**
         * Farm overview snapshot — crops + animals with care/growth state.
         * Works from anywhere (town/zones); used by the Farm Status modal.
         */
        app.get("/api/farm-status", async (req, res) => {
            const ownerId = String(req.query.ownerId ?? "").trim();
            if (!ownerId) {
                res.status(400).json({ error: "ownerId required" });
                return;
            }
            try {
                const snap = await FarmManager.getStatusSnapshot(ownerId);
                res.json(snap);
            } catch (err) {
                console.error("farm-status error:", err);
                res.status(500).json({ error: "failed to load farm status" });
            }
        });

        /**
         * Use @colyseus/monitor
         * It is recommended to protect this route with a password
         * Read more: https://docs.colyseus.io/tools/monitoring/#restrict-access-to-the-panel-using-a-password
         */
        app.use("/monitor", monitor());

        /**
         * Use @colyseus/playground
         * (It is not recommended to expose this route in a production environment)
         */
        if (process.env.NODE_ENV !== "production") {
            app.use("/", playground());
        }
    }

});

export default server;