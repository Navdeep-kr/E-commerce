import { NextResponse } from "next/server";
import { z } from "zod";
import { TaskService, type OpsTask } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("tasks", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const dbTasks = db.getTasks(auth.session.organizationId);
  const opsTasks: OpsTask[] = dbTasks.map((t) => {
    const rawTeam = (t.team || "").toLowerCase();
    const assignedRole: OpsTask["assignedRole"] =
      rawTeam.includes("fulfill") || rawTeam.includes("warehouse")
        ? "fulfillment"
        : rawTeam.includes("invent") || rawTeam.includes("purchas")
          ? "inventory"
          : rawTeam.includes("sup")
            ? "support"
            : rawTeam.includes("fin")
              ? "finance"
              : "admin";

    return {
      id: t.id,
      title: t.title,
      description: t.description || "",
      status: t.status === "review" ? "in_progress" : t.status,
      priority: t.priority,
      assignedRole,
      assignedUser: auth.session.fullName,
      dueDateIso: t.updated_at,
      linkedEntities: [],
      createdAtIso: t.created_at,
    };
  });

  const grouped = TaskService.groupTasksByStatus(opsTasks);

  return NextResponse.json({
    tasks: opsTasks,
    grouped,
    totalCount: opsTasks.length,
  });
}

const taskActionSchema = z.union([
  z.object({
    action: z.literal("create"),
    title: z.string().min(2),
    description: z.string().default(""),
    priority: z.enum(["low", "medium", "high"]).default("medium"),
    team: z.string().default("Operations"),
  }),
  z.object({
    action: z.literal("update_status").optional(),
    taskId: z.string().min(1),
    newStatus: z.enum(["todo", "in_progress", "blocked", "done"]),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireApiSession("tasks", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();
    const parsed = taskActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid task payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    if ("title" in parsed.data) {
      const created = db.createTask(orgId, parsed.data);
      await db.flushAsync();
      return NextResponse.json({ success: true, task: created }, { status: 201 });
    }

    const updated = db.updateTaskStatus(orgId, parsed.data.taskId, parsed.data.newStatus);
    if (!updated) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      taskId: updated.id,
      status: updated.status,
      message: `Task "${updated.title}" moved to ${updated.status}.`,
    });
  } catch (error) {
    console.error("Task update error:", error);
    return NextResponse.json({ error: "Failed to update task" }, { status: 500 });
  }
}
