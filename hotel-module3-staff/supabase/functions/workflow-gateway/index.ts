import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Role = "guest" | "employee" | "admin";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PRIORITY_WEIGHTS: Record<string, number> = {
  urgent: 3,
  high: 2,
  normal: 1,
  low: 1,
};

const ROUTES: Record<string, string | null> = {
  concierge_chat: "hotel-m1-ai-concierge",
  booking_action: "hotel-m1-booking-lifecycle",
  assign_task: null,
  reassign_task: null,
  auto_assign_pending: null,
  manage_employee: null,
  manage_shift: null,
  generate_insights: "721cd4d6-5bf3-4ede-91c7-8e479e293644",
};

const EMPLOYEE_ACTIONS = new Set([
  "create_employee",
  "update_employee",
  "set_employee_status",
  "list_employees",
]);

export interface WorkflowGatewayDeps {
  getEnv?: (key: string) => string | undefined;
  createSupabaseClient?: typeof createClient;
  fetchImpl?: typeof fetch;
}

export function createWorkflowGatewayHandler(deps: WorkflowGatewayDeps = {}) {
  const readEnv =
    deps.getEnv ??
    ((key: string) => {
      const denoObj = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno;
      return denoObj?.env?.get(key);
    });
  const makeClient = deps.createSupabaseClient ?? createClient;
  const doFetch = deps.fetchImpl ?? fetch;

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    if (req.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return json({ error: "unauthorized" }, 401);
    }

    const supabaseUrl = readEnv("SUPABASE_URL");
    const anonKey = readEnv("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !anonKey) {
      return json({ error: "supabase_not_configured" }, 500);
    }

    const userClient = makeClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return json({ error: "unauthorized" }, 401);
    }

    const user = userData.user;

    const { data: profile, error: profErr } = await userClient
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .single();

    if (profErr || !profile) {
      return json({ error: "profile_not_found" }, 403);
    }

    const role = profile.role as Role;
    const actorName = profile.full_name || user.email || "Administrator";

    let body: {
      action?: string;
      payload?: Record<string, unknown>;
    };

    try {
      body = await req.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const action = body.action ?? "";
    const payload = body.payload ?? {};

    if (!Object.prototype.hasOwnProperty.call(ROUTES, action) && !EMPLOYEE_ACTIONS.has(action)) {
      return json({ error: "unknown_action", action }, 400);
    }

    const getAdminClient = () => {
      const serviceKey =
        readEnv("SERVICE_ROLE_KEY") ?? readEnv("SUPABASE_SERVICE_ROLE_KEY");
      if (!serviceKey) return null;
      return makeClient(supabaseUrl, serviceKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });
    };

    // 4. Employee Management (preserved 1:1 from deployed v27)
    if (EMPLOYEE_ACTIONS.has(action)) {
      if (role !== "admin") {
        return json({ error: "forbidden" }, 403);
      }

      const adminClient = getAdminClient();
      if (!adminClient) {
        return json({ error: "service_role_key_not_configured" }, 500);
      }

      if (action === "list_employees") {
        const { data: employees, error } = await adminClient
          .from("employees")
          .select("id, profile_id, department_id, job_title, is_active, created_at")
          .order("created_at", { ascending: false });

        if (error) {
          return json({ error: "employees_fetch_failed", detail: error.message }, 500);
        }

        const profileIds = [...new Set((employees ?? []).map((e) => e.profile_id))];
        const departmentIds = [
          ...new Set((employees ?? []).map((e) => e.department_id).filter(Boolean)),
        ];

        const [profilesResult, departmentsResult] = await Promise.all([
          profileIds.length
            ? adminClient.from("profiles").select("id, full_name, phone").in("id", profileIds)
            : Promise.resolve({ data: [], error: null }),
          departmentIds.length
            ? adminClient.from("departments").select("id, name").in("id", departmentIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

        if (profilesResult.error || departmentsResult.error) {
          return json({ error: "employee_details_fetch_failed" }, 500);
        }

        const profilesMap = new Map((profilesResult.data ?? []).map((p) => [p.id, p]));
        const departmentsMap = new Map((departmentsResult.data ?? []).map((d) => [d.id, d]));

        const result = (employees ?? []).map((employee) => ({
          ...employee,
          profile: profilesMap.get(employee.profile_id) ?? null,
          department: employee.department_id
            ? departmentsMap.get(employee.department_id) ?? null
            : null,
        }));

        return json({ success: true, employees: result });
      }

      if (action === "create_employee") {
        const email =
          typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
        const password = typeof payload.password === "string" ? payload.password : "";
        const fullName =
          typeof payload.full_name === "string" ? payload.full_name.trim() : "";
        const phone = typeof payload.phone === "string" ? payload.phone.trim() : null;
        const jobTitle =
          typeof payload.job_title === "string" ? payload.job_title.trim() : "";
        const departmentId = payload.department_id ?? null;

        if (!email || !email.includes("@")) return json({ error: "invalid_email" }, 400);
        if (password.length < 8) return json({ error: "password_too_short" }, 400);
        if (!fullName || !jobTitle) return json({ error: "missing_required_fields" }, 400);
        if (
          departmentId !== null &&
          (typeof departmentId !== "string" || !UUID_RE.test(departmentId))
        ) {
          return json({ error: "invalid_department_id" }, 400);
        }

        if (departmentId) {
          const { data: department, error } = await adminClient
            .from("departments")
            .select("id")
            .eq("id", departmentId)
            .maybeSingle();
          if (error || !department) return json({ error: "department_not_found" }, 400);
        }

        const { data: authData, error: authError } =
          await adminClient.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName },
          });

        if (authError || !authData.user) {
          return json(
            { error: "auth_user_creation_failed", detail: authError?.message },
            400
          );
        }

        const newUserId = authData.user.id;
        const { error: profileError } = await adminClient
          .from("profiles")
          .update({ full_name: fullName, phone, role: "employee" })
          .eq("id", newUserId);

        if (profileError) {
          await adminClient.auth.admin.deleteUser(newUserId);
          return json(
            { error: "employee_profile_creation_failed", detail: profileError.message },
            500
          );
        }

        const { data: employee, error: employeeError } = await adminClient
          .from("employees")
          .insert({
            profile_id: newUserId,
            department_id: departmentId,
            job_title: jobTitle,
            is_active: true,
          })
          .select()
          .single();

        if (employeeError) {
          await adminClient.auth.admin.deleteUser(newUserId);
          return json(
            { error: "employee_record_creation_failed", detail: employeeError.message },
            500
          );
        }

        return json({ success: true, message: "employee_created", employee }, 201);
      }

      if (action === "update_employee") {
        const employeeId = payload.employee_id;
        if (typeof employeeId !== "string" || !UUID_RE.test(employeeId)) {
          return json({ error: "invalid_employee_id" }, 400);
        }

        const { data: employee, error: findError } = await adminClient
          .from("employees")
          .select("id, profile_id")
          .eq("id", employeeId)
          .maybeSingle();

        if (findError || !employee) {
          return json({ error: "employee_not_found" }, 404);
        }

        const fullName =
          typeof payload.full_name === "string" ? payload.full_name.trim() : null;
        const phone = typeof payload.phone === "string" ? payload.phone.trim() : null;
        const jobTitle =
          typeof payload.job_title === "string" ? payload.job_title.trim() : null;
        const departmentId = payload.department_id;

        if (departmentId !== undefined && departmentId !== null) {
          if (typeof departmentId !== "string" || !UUID_RE.test(departmentId)) {
            return json({ error: "invalid_department_id" }, 400);
          }
          const { data: department, error } = await adminClient
            .from("departments")
            .select("id")
            .eq("id", departmentId)
            .maybeSingle();
          if (error || !department) return json({ error: "department_not_found" }, 400);
        }

        if (fullName !== null || payload.phone !== undefined) {
          const profileUpdate: Record<string, unknown> = {};
          if (fullName !== null) profileUpdate.full_name = fullName;
          if (payload.phone !== undefined) profileUpdate.phone = phone;

          const { error } = await adminClient
            .from("profiles")
            .update(profileUpdate)
            .eq("id", employee.profile_id);
          if (error) {
            return json({ error: "profile_update_failed", detail: error.message }, 500);
          }
        }

        const employeeUpdate: Record<string, unknown> = {};
        if (jobTitle !== null) employeeUpdate.job_title = jobTitle;
        if (departmentId !== undefined) employeeUpdate.department_id = departmentId;

        if (Object.keys(employeeUpdate).length > 0) {
          const { error } = await adminClient
            .from("employees")
            .update(employeeUpdate)
            .eq("id", employeeId);
          if (error) {
            return json({ error: "employee_update_failed", detail: error.message }, 500);
          }
        }

        return json({ success: true, message: "employee_updated" });
      }

      if (action === "set_employee_status") {
        const employeeId = payload.employee_id;
        const isActive = payload.is_active;

        if (typeof employeeId !== "string" || !UUID_RE.test(employeeId)) {
          return json({ error: "invalid_employee_id" }, 400);
        }
        if (typeof isActive !== "boolean") {
          return json({ error: "invalid_employee_status" }, 400);
        }

        const { data, error } = await adminClient
          .from("employees")
          .update({ is_active: isActive })
          .eq("id", employeeId)
          .select("id, is_active")
          .maybeSingle();

        if (error) {
          return json(
            { error: "employee_status_update_failed", detail: error.message },
            500
          );
        }
        if (!data) {
          return json({ error: "employee_not_found" }, 404);
        }

        return json({ success: true, message: "employee_status_updated", employee: data });
      }
    }

    // 4b. Module 3 Task Assignment & Reassignment (Admin-only, concurrency-safe)
    if (action === "assign_task" || action === "reassign_task") {
      if (role !== "admin") {
        return json({ error: "forbidden" }, 403);
      }

      const taskId = payload.task_id;
      const employeeId = payload.employee_id;
      const reason =
        typeof payload.reason === "string" ? payload.reason.trim().slice(0, 500) : null;
      const hasExpectedPrev = Object.prototype.hasOwnProperty.call(
        payload,
        "expected_previous_employee_id"
      );
      const expectedPrevRaw = payload.expected_previous_employee_id;
      const expectedPrevId =
        typeof expectedPrevRaw === "string" && UUID_RE.test(expectedPrevRaw)
          ? expectedPrevRaw
          : expectedPrevRaw === null
          ? null
          : undefined;

      if (typeof taskId !== "string" || !UUID_RE.test(taskId)) {
        return json({ error: "invalid_task_id" }, 400);
      }
      if (typeof employeeId !== "string" || !UUID_RE.test(employeeId)) {
        return json({ error: "invalid_employee_id" }, 400);
      }
      if (hasExpectedPrev && expectedPrevId === undefined) {
        return json({ error: "invalid_expected_previous_employee_id" }, 400);
      }

      const adminClient = getAdminClient();
      if (!adminClient) {
        return json({ error: "service_role_key_not_configured" }, 500);
      }

      // Prefer atomic row-locked RPC (`rpc_m3_assign_or_reassign_task`) when migration 000500 is active
      if (typeof (adminClient as { rpc?: unknown }).rpc === "function") {
        const rpcRes = await adminClient.rpc("rpc_m3_assign_or_reassign_task", {
          p_task_id: taskId,
          p_employee_id: employeeId,
          p_actor_profile_id: user.id,
          p_mode: action === "assign_task" ? "assign" : "reassign",
          p_expected_old_assignee_id: expectedPrevId ?? null,
          p_check_expected_old: hasExpectedPrev,
          p_reason: reason,
        });

        if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
          const out = rpcRes.data as Record<string, any>;
          if (!out.ok) {
            return json({ error: out.error || "assignment_failed" }, Number(out.status || 409));
          }
          if (out.unchanged) {
            return json({
              success: true,
              message: "task_unchanged",
              previous_employee_id: out.previous_employee_id,
              task: out.task,
            });
          }

          const updatedTask = out.task;
          const previousEmployeeId = out.previous_employee_id as string | null;
          const assigneeProfileId = out.assignee_profile_id as string | null;

          if (assigneeProfileId) {
            await adminClient.from("notifications").insert({
              profile_id: assigneeProfileId,
              title: previousEmployeeId ? "Task Reassigned to You" : "New Task Assigned",
              message: previousEmployeeId
                ? `You have been assigned task "${updatedTask.title || taskId}"${
                    reason ? ` (Reason: ${reason})` : ""
                  }. Ref: ${updatedTask.id}`
                : `You have been assigned task: ${updatedTask.title || taskId} (Ref: ${updatedTask.id})`,
              is_read: false,
            });
          }

          if (previousEmployeeId && previousEmployeeId !== employeeId) {
            const { data: prevEmp } = await adminClient
              .from("employees")
              .select("profile_id")
              .eq("id", previousEmployeeId)
              .maybeSingle();

            if (prevEmp?.profile_id && prevEmp.profile_id !== assigneeProfileId) {
              await adminClient.from("notifications").insert({
                profile_id: prevEmp.profile_id,
                title: "Task Reassigned",
                message: `Task "${updatedTask.title || taskId}" was reassigned by ${actorName}${
                  reason ? ` (${reason})` : ""
                }. Ref: ${updatedTask.id}`,
                is_read: false,
              });
            }
          }

          return json({
            success: true,
            message: previousEmployeeId ? "task_reassigned" : "task_assigned",
            previous_employee_id: previousEmployeeId,
            task: updatedTask,
          });
        }
      }

      // Compare-and-swap fallback when `rpc_m3_assign_or_reassign_task` is not yet deployed
      const { data: employee, error: empErr } = await adminClient
        .from("employees")
        .select("id, profile_id, is_active, department_id")
        .eq("id", employeeId)
        .maybeSingle();

      if (empErr || !employee) {
        return json({ error: "employee_not_found" }, 404);
      }
      if (!employee.is_active) {
        return json(
          { error: "employee_off_duty", detail: "Cannot assign tasks to off-duty staff." },
          409
        );
      }

      const { data: existingTask, error: taskFetchErr } = await adminClient
        .from("tasks")
        .select("id, title, status, assigned_employee_id, department_id")
        .eq("id", taskId)
        .maybeSingle();

      if (taskFetchErr || !existingTask) {
        return json({ error: "task_not_found" }, 404);
      }

      if (existingTask.status === "completed" || existingTask.status === "cancelled") {
        return json({ error: "task_already_closed", status: existingTask.status }, 409);
      }

      if (existingTask.assigned_employee_id === employeeId) {
        return json({
          success: true,
          message: "task_unchanged",
          previous_employee_id: existingTask.assigned_employee_id,
          task: existingTask,
        });
      }

      if (action === "assign_task" && existingTask.assigned_employee_id !== null) {
        return json({ error: "concurrent_assignment_conflict" }, 409);
      }

      if (
        action === "reassign_task" &&
        hasExpectedPrev &&
        existingTask.assigned_employee_id !== expectedPrevId
      ) {
        return json({ error: "concurrent_assignment_conflict" }, 409);
      }

      const previousEmployeeId = existingTask.assigned_employee_id;
      const nextStatus = existingTask.status === "in_progress" ? "in_progress" : "assigned";

      let casQuery = adminClient
        .from("tasks")
        .update({
          assigned_employee_id: employeeId,
          status: nextStatus,
        })
        .eq("id", taskId)
        .eq("status", existingTask.status);

      casQuery =
        previousEmployeeId === null
          ? casQuery.is("assigned_employee_id", null)
          : casQuery.eq("assigned_employee_id", previousEmployeeId);

      const { data: updatedTask, error: taskErr } = await casQuery
        .select("id, title, status, assigned_employee_id")
        .maybeSingle();

      if (taskErr) {
        return json({ error: "task_assignment_failed", detail: taskErr.message }, 500);
      }
      if (!updatedTask) {
        return json({ error: "concurrent_assignment_conflict" }, 409);
      }

      if (employee.profile_id) {
        await adminClient.from("notifications").insert({
          profile_id: employee.profile_id,
          title: previousEmployeeId ? "Task Reassigned to You" : "New Task Assigned",
          message: previousEmployeeId
            ? `You have been assigned task "${updatedTask.title || taskId}"${
                reason ? ` (Reason: ${reason})` : ""
              }. Ref: ${updatedTask.id}`
            : `You have been assigned task: ${updatedTask.title || taskId} (Ref: ${updatedTask.id})`,
          is_read: false,
        });
      }

      if (previousEmployeeId && previousEmployeeId !== employeeId) {
        const { data: prevEmp } = await adminClient
          .from("employees")
          .select("profile_id")
          .eq("id", previousEmployeeId)
          .maybeSingle();

        if (prevEmp?.profile_id && prevEmp.profile_id !== employee.profile_id) {
          await adminClient.from("notifications").insert({
            profile_id: prevEmp.profile_id,
            title: "Task Reassigned",
            message: `Task "${updatedTask.title || taskId}" was reassigned by ${actorName}${
              reason ? ` (${reason})` : ""
            }. Ref: ${updatedTask.id}`,
            is_read: false,
          });
        }
      }

      return json(
        {
          success: true,
          message: previousEmployeeId ? "task_reassigned" : "task_assigned",
          previous_employee_id: previousEmployeeId,
          task: updatedTask,
        },
        200
      );
    }

    // 4c. Module 3 Bulk Shift-Aware Auto-Assign Pending (Admin-only, retry & concurrency safe)
    if (action === "auto_assign_pending") {
      if (role !== "admin") {
        return json({ error: "forbidden" }, 403);
      }

      const adminClient = getAdminClient();
      if (!adminClient) {
        return json({ error: "service_role_key_not_configured" }, 500);
      }

      const requestedIds = Array.isArray(payload.task_ids)
        ? payload.task_ids.filter(
            (id): id is string => typeof id === "string" && UUID_RE.test(id)
          )
        : null;

      let tasksQuery = adminClient
        .from("tasks")
        .select("id, title, department_id, priority, status, assigned_employee_id")
        .is("assigned_employee_id", null)
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(50);

      if (requestedIds && requestedIds.length > 0) {
        tasksQuery = tasksQuery.in("id", requestedIds);
      }

      const nowIso = new Date().toISOString();
      const [tasksRes, empsRes, openTasksRes, shiftsRes] = await Promise.all([
        tasksQuery,
        adminClient
          .from("employees")
          .select("id, profile_id, department_id, is_active")
          .eq("is_active", true),
        adminClient
          .from("tasks")
          .select("assigned_employee_id, priority")
          .in("status", ["assigned", "in_progress"])
          .not("assigned_employee_id", "is", null),
        adminClient
          .from("shifts")
          .select("employee_id, start_time, end_time")
          .lte("start_time", nowIso)
          .gt("end_time", nowIso),
      ]);

      if (tasksRes.error || empsRes.error || openTasksRes.error) {
        return json(
          {
            error: "bulk_assign_query_failed",
            detail:
              tasksRes.error?.message ||
              empsRes.error?.message ||
              openTasksRes.error?.message,
          },
          500
        );
      }

      const pendingTasks = tasksRes.data ?? [];
      const activeEmployees = empsRes.data ?? [];
      const onShiftSet = new Set((shiftsRes.data ?? []).map((s) => s.employee_id));

      const workloadScoreMap = new Map<string, number>();
      const activeCountMap = new Map<string, number>();

      for (const emp of activeEmployees) {
        workloadScoreMap.set(emp.id, 0);
        activeCountMap.set(emp.id, 0);
      }

      for (const openTask of openTasksRes.data ?? []) {
        const empId = openTask.assigned_employee_id;
        if (!empId) continue;
        const weight =
          PRIORITY_WEIGHTS[String(openTask.priority || "normal").toLowerCase()] ?? 1;
        workloadScoreMap.set(empId, (workloadScoreMap.get(empId) ?? 0) + weight);
        activeCountMap.set(empId, (activeCountMap.get(empId) ?? 0) + 1);
      }

      const results: Array<{
        task_id: string;
        title: string;
        outcome: "assigned" | "skipped_concurrent" | "no_eligible_staff" | "failed";
        assigned_employee_id?: string;
        on_shift?: boolean;
        error?: string;
      }> = [];

      for (const task of pendingTasks) {
        const deptCandidates = activeEmployees.filter(
          (e) => e.is_active && e.department_id === task.department_id
        );

        if (deptCandidates.length === 0) {
          results.push({
            task_id: task.id,
            title: task.title,
            outcome: "no_eligible_staff",
          });
          continue;
        }

        deptCandidates.sort((a, b) => {
          const aShift = onShiftSet.has(a.id) ? 1 : 0;
          const bShift = onShiftSet.has(b.id) ? 1 : 0;
          if (aShift !== bShift) return bShift - aShift;

          const aScore = workloadScoreMap.get(a.id) ?? 0;
          const bScore = workloadScoreMap.get(b.id) ?? 0;
          if (aScore !== bScore) return aScore - bScore;

          const aCount = activeCountMap.get(a.id) ?? 0;
          const bCount = activeCountMap.get(b.id) ?? 0;
          if (aCount !== bCount) return aCount - bCount;

          return a.id.localeCompare(b.id);
        });

        const chosen = deptCandidates[0];

        const { data: updated, error: updErr } = await adminClient
          .from("tasks")
          .update({
            assigned_employee_id: chosen.id,
            status: "assigned",
          })
          .eq("id", task.id)
          .is("assigned_employee_id", null)
          .eq("status", "pending")
          .select("id, title")
          .maybeSingle();

        if (updErr) {
          results.push({
            task_id: task.id,
            title: task.title,
            outcome: "failed",
            error: updErr.message,
          });
          continue;
        }

        if (!updated) {
          results.push({
            task_id: task.id,
            title: task.title,
            outcome: "skipped_concurrent",
          });
          continue;
        }

        const weight =
          PRIORITY_WEIGHTS[String(task.priority || "normal").toLowerCase()] ?? 1;
        workloadScoreMap.set(chosen.id, (workloadScoreMap.get(chosen.id) ?? 0) + weight);
        activeCountMap.set(chosen.id, (activeCountMap.get(chosen.id) ?? 0) + 1);

        if (chosen.profile_id) {
          await adminClient.from("notifications").insert({
            profile_id: chosen.profile_id,
            title: "New Task Assigned",
            message: `You have been assigned task: ${updated.title || task.id} (Ref: ${updated.id})`,
            is_read: false,
          });
        }

        results.push({
          task_id: task.id,
          title: task.title,
          outcome: "assigned",
          assigned_employee_id: chosen.id,
          on_shift: onShiftSet.has(chosen.id),
        });
      }

      const assignedCount = results.filter((r) => r.outcome === "assigned").length;
      const skippedCount = results.filter((r) => r.outcome === "skipped_concurrent").length;
      const noStaffCount = results.filter((r) => r.outcome === "no_eligible_staff").length;
      const failedCount = results.filter((r) => r.outcome === "failed").length;

      return json({
        success: failedCount === 0,
        partial: assignedCount > 0 && (noStaffCount > 0 || failedCount > 0),
        summary: {
          total: results.length,
          assigned: assignedCount,
          skipped_concurrent: skippedCount,
          no_eligible_staff: noStaffCount,
          failed: failedCount,
        },
        results,
      });
    }

    // 5. Existing M1/M4 actions preserved from v27
    if (action === "concierge_chat") {
      const message = typeof payload.message === "string" ? payload.message.trim() : "";
      const language = payload.language;
      if (!message || message.length > 500) return json({ error: "invalid_message" }, 400);
      if (language !== "en" && language !== "ar") {
        return json({ error: "invalid_language" }, 400);
      }
      payload.message = message;
    }

    if (action === "booking_action") {
      const bookingId = payload.booking_id;
      const act = payload.action;

      if (typeof bookingId !== "string" || !UUID_RE.test(bookingId)) {
        return json({ error: "invalid_booking_id" }, 400);
      }
      if (act !== "check_in" && act !== "check_out" && act !== "cancel") {
        return json({ error: "invalid_booking_action" }, 400);
      }

      if (act === "check_in" || act === "check_out") {
        if (role !== "employee" && role !== "admin") {
          return json({ error: "forbidden" }, 403);
        }
      } else {
        if (role === "employee") {
          return json({ error: "forbidden" }, 403);
        }

        const { data: booking, error: bErr } = await userClient
          .from("bookings")
          .select("id, status")
          .eq("id", bookingId)
          .maybeSingle();

        if (bErr) {
          return json({ error: "booking_lookup_failed", detail: bErr.message }, 500);
        }
        if (!booking) {
          return json({ error: "booking_not_found_or_not_yours" }, 404);
        }
        if (booking.status !== "pending" && booking.status !== "confirmed") {
          return json(
            { error: "booking_not_cancellable", status: booking.status },
            409
          );
        }
      }
    }

    // 6. Existing n8n forwarding preserved from v27
    const path = ROUTES[action];
    if (!path) {
      return json({ error: "not_connected", action }, 501);
    }

    const base = readEnv("N8N_BASE_URL");
    const secret = readEnv("N8N_GATEWAY_SECRET");
    if (!base || !secret) {
      return json({ error: "gateway_not_configured" }, 500);
    }

    try {
      const res = await doFetch(`${base.replace(/\/$/, "")}/webhook/${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": secret,
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({
          action,
          payload,
          user: { id: user.id, role },
        }),
        signal: AbortSignal.timeout(600000),
      });

      const text = await res.text();
      let data: unknown;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { raw: text };
      }

      if (!res.ok) {
        return json(
          {
            error: "workflow_error",
            workflow_status: res.status,
            detail: data,
          },
          502
        );
      }

      return json(data, 200);
    } catch (e) {
      return json(
        {
          error: "workflow_unreachable",
          detail: String(e),
        },
        502
      );
    }
  };
}

const denoGlobal = (globalThis as { Deno?: { serve?: (h: (req: Request) => Promise<Response>) => void } }).Deno;
if (denoGlobal && typeof denoGlobal.serve === "function") {
  denoGlobal.serve(createWorkflowGatewayHandler());
}
