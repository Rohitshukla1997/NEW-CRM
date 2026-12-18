import { z } from "zod";
import { HR_REQUEST_CATEGORIES } from "@/models/hrms/HrOperations";

export const CreateHrRequestSchema = z.object({
  category: z.enum(HR_REQUEST_CATEGORIES).default("GENERAL"),
  subject: z.string().min(3, "Subject is required").trim(),
  description: z.string().min(5, "Description is required").trim(),
});

export const ResolveHrRequestSchema = z.object({
  status: z.enum(["IN_REVIEW", "RESOLVED", "REJECTED"]),
  resolutionNote: z.string().trim().optional().default(""),
});

export const MarkNotificationsReadSchema = z.object({
  notificationId: z.string().optional(),
  markAll: z.boolean().optional().default(false),
});
