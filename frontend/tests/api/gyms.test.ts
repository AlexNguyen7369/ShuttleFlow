import { beforeAll, describe, expect, it } from "vitest";
import { GET as detailRoute } from "@/app/api/gyms/[gymId]/route";
import { GET as listRoute } from "@/app/api/gyms/route";
import { reset } from "@/server/db/setup";
import { ALEX, call, COURT } from "../helpers";

beforeAll(reset);

const list = (as: typeof ALEX | null = ALEX) => call(listRoute, "GET", "/api/gyms", { as });
const detail = (id: string, as: typeof ALEX | null = ALEX) =>
  call(detailRoute, "GET", `/api/gyms/${id}`, { as, params: { gymId: id } });

describe("GET /api/gyms", () => {
  it("401 when signed out: gym information is for signed-in users", async () => {
    const response = await list(null);
    expect([response.status, response.json]).toEqual([401, { error: "Authentication is required." }]);
  });

  it("lists partner gyms with their hours and court counts, for customers and providers", async () => {
    const { status, json } = await list();
    expect(status).toBe(200);
    expect(json).toEqual([{
      gymId: 1, name: "ShuttleFlow Arena", area: "Test area", address: "1 Test Way", city: "Testville", zip: "00000",
      totalCourts: 3, courtsApproximate: false, reservableCourts: 1,
      hours: [{ days: "Mon-Fri", hours: "7:00 AM - 10:00 PM" }, { days: "Sat-Sun", hours: "8:00 AM - 8:00 PM" }],
    }]);
    expect((await list(COURT)).status).toBe(200);
  });
});

describe("GET /api/gyms/{id}", () => {
  it("401 when signed out, 404 for an unknown gym, 400 for a bad id", async () => {
    expect((await detail("1", null)).status).toBe(401);
    const missing = await detail("99");
    expect([missing.status, missing.json]).toEqual([404, { error: "Gym not found." }]);
    expect((await detail("abc")).status).toBe(400);
    expect((await detail("0")).status).toBe(400);
  });

  it("returns contact details, policies, classes, coaches and the reservable courts with their prices", async () => {
    const { status, json } = await detail("1");
    expect(status).toBe(200);
    expect(json).toMatchObject({
      gymId: 1, name: "ShuttleFlow Arena", phone: "555-0100", email: "arena@shuttleflow.com", website: "https://example.com",
      totalCourts: 3, courtsApproximate: false,
      openPlayInfo: "Drop-in is $10, paid at the front desk.",
      reservationPolicy: "Reserve by the hour. Cancel before the start time.",
      lessonInfo: "Private lessons are arranged with the front desk.",
      hours: [{ days: "Mon-Fri", hours: "7:00 AM - 10:00 PM" }, { days: "Sat-Sun", hours: "8:00 AM - 8:00 PM" }],
      classes: [{ level: "Beginner", ages: "6-19", schedule: "Mon 4:00-6:00 PM", price: "$100 per month", description: "For new players." }],
      coaches: [{ name: "Demo Coach One", focus: "Singles", isDemo: true }],
      courts: [{
        providerId: 1, name: "Court 3",
        services: [
          { serviceId: 1, name: "Singles Court Rental", durationMin: 60, maxPlayers: 2, price: 20 },
          { serviceId: 2, name: "Doubles Court Rental", durationMin: 60, maxPlayers: 4, price: 20 },
        ],
      }],
    });
    // Internal columns stay internal; coaches (provider type COACH) are not reservable courts.
    expect(json).not.toHaveProperty("managerUserId");
    expect(json.courts).toHaveLength(1);
  });
});
