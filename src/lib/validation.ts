import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const money = z.coerce.number().min(0, "can't be negative").max(100_000_000);
const text = (max = 200) => z.string().trim().max(max).default("");

export const bookingInput = z
  .object({
    business_id: z.string().min(1),
    unit_id: z.string().min(1, "choose a room"),
    guest_name: z.string().trim().min(1, "enter the guest name").max(120),
    guest_phone: text(30),
    check_in: isoDate,
    check_out: isoDate,
    amount: money,
    channel: text(60),
    remarks: text(300),
  })
  .refine((b) => b.check_out > b.check_in, {
    message: "check-out must be after check-in",
    path: ["check_out"],
  });

const optNum = (max: number) => z.coerce.number().min(0).max(max).default(0);
const hhmm = z.string().trim().regex(/^$|^\d{2}:\d{2}$/, "use HH:MM").default("");

export const tripInput = z
  .object({
    business_id: z.string().min(1),
    unit_id: z.string().min(1, "choose a vehicle"),
    customer_name: z.string().trim().min(1, "enter the customer's name").max(120),
    customer_phone: text(30),
    trip_type: z.string().trim().max(60).default("Local"),
    pickup: text(160),
    destination: text(160),
    start_date: isoDate,
    start_time: hhmm,
    end_date: isoDate,
    passengers: optNum(100),
    driver: text(80),
    km_start: optNum(9_999_999),
    km_end: optNum(9_999_999),
    rate_type: z.enum(["PACKAGE", "PER_KM", "PER_DAY"]).default("PACKAGE"),
    rate: optNum(10_000_000),
    amount: money.default(0),
    received: money.default(0),
    payment_mode: text(40),
    status: z.enum(["ENQUIRY", "CONFIRMED", "ONGOING", "COMPLETED", "CANCELLED"]).default("ENQUIRY"),
    source: text(60),
    remarks: text(500),
  })
  .refine((t) => t.end_date >= t.start_date, { message: "return date can't be before the start date", path: ["end_date"] })
  .refine((t) => !t.km_end || !t.km_start || t.km_end >= t.km_start, {
    message: "closing km must be more than starting km",
    path: ["km_end"],
  })
  .refine((t) => t.status === "ENQUIRY" || t.status === "CANCELLED" || t.amount > 0, {
    message: "enter the trip fare before confirming",
    path: ["amount"],
  });

/** What the public website form may send. Everything else is set by the server. */
export const websiteEnquiryInput = z.object({
  business_id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2, "enter your name").max(80),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{8,16}$/, "enter a valid phone number"),
  pickup: z.string().trim().max(160).default(""),
  destination: z.string().trim().max(160).default(""),
  date: isoDate,
  time: hhmm,
  return_date: z.string().trim().regex(/^$|^\d{4}-\d{2}-\d{2}$/).default(""),
  passengers: optNum(100),
  trip_type: z.string().trim().max(60).default(""),
  message: z.string().trim().max(500).default(""),
  vehicle: z.string().trim().max(60).default(""), // which vehicle the customer picked, e.g. "urbania" or "coach"
  website: z.string().max(0, "spam").optional(), // honeypot: real users leave it empty
});

export const incomeInput = z.object({
  business_id: z.string().min(1),
  date: isoDate,
  category: z.string().trim().min(1).max(60),
  amount: money,
  description: text(300),
});

export const expenseInput = z.object({
  business_id: z.string().min(1),
  date: isoDate,
  category: z.enum(["RENT", "SALARY", "MAINTENANCE", "FUEL", "TOLL", "OTHERS"]),
  amount: money,
  description: text(300),
  paid_to: text(120),
});

export const userInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "use at least 8 characters").optional(),
  role: z.enum(["ADMIN", "PROPERTY", "USER"]),
  status: z.enum(["ACTIVE", "DISABLED"]).default("ACTIVE"),
  phone: text(30),
  business_ids: z.array(z.string()).default([]),
});

export const businessInput = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(["RESORT", "TRAVEL", "PHARMACY", "INSTITUTE", "OTHER"]),
  location: text(120),
  status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
  manager_share_pct: z.coerce.number().min(0).max(100),
  notes: text(500),
});

export const unitInput = z.object({
  id: z.string().optional(),
  floor: z.coerce.number().int().min(-2).max(100),
  floor_label: z.string().trim().max(60).default(""),
  name: z.string().trim().min(1).max(60),
  base_rate: money.default(0),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const shareholdersInput = z
  .array(
    z.object({
      id: z.string().optional(),
      name: z.string().trim().min(1).max(120),
      user_id: z.string().default(""),
      share_pct: z.coerce.number().gt(0).max(100),
    }),
  )
  .refine((list) => Math.abs(list.reduce((s, x) => s + x.share_pct, 0) - 100) < 0.01, {
    message: "investor shares must add up to 100%",
  });

export const monthParam = z.string().regex(/^\d{4}-\d{2}$/, "use YYYY-MM");
