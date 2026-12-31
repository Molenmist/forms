
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Action = "create" | "password" | "role";

interface RequestBody {
  action: Action;
  email?: string;
  password?: string;
  userId?: string;
  role?: "admin" | "editor";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY"
    );

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Supabase environment variables are missing.");
    }

    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Authenticate the requesting user.
    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return respond({ error: "Invalid access token" }, 401);
    }

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return respond({ error: "Invalid session" }, 401);
    }

    // Verify administrator role.
    const { data: profile, error: profileError } =
      await supabaseAdmin
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

    if (profileError) {
      throw profileError;
    }

    if (profile?.role !== "admin") {
      return respond(
        { error: "Admin access required" },
        403
      );
    }

    // Parse request body.
    let body: RequestBody;

    try {
      body = await req.json();
    } catch {
      return respond({ error: "Invalid JSON body" }, 400);
    }

    const { action, email, password, userId, role } = body;

    // CREATE USER
    if (action === "create") {
      if (!email || !password || !role) {
        return respond(
          { error: "Email, password and role are required" },
          400
        );
      }

      if (!["admin", "editor"].includes(role)) {
        return respond({ error: "Invalid role" }, 400);
      }

      if (password.length < 8) {
        return respond(
          { error: "Password must contain at least 8 characters" },
          400
        );
      }

      const normalizedEmail = email.trim().toLowerCase();

      const { data, error } =
        await supabaseAdmin.auth.admin.createUser({
          email: normalizedEmail,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: "",
          },
        });

      if (error) {
        return respond({ error: error.message }, 400);
      }

      // Create the corresponding profile.
      const { error: insertError } =
        await supabaseAdmin
          .from("profiles")
          .upsert(
            {
              id: data.user.id,
              role,
            },
            { onConflict: "id" }
          );

      if (insertError) {
        // Roll back the Auth user if profile creation fails.
        const { error: rollbackError } =
          await supabaseAdmin.auth.admin.deleteUser(
            data.user.id
          );

        if (rollbackError) {
          console.error(
            "User rollback failed:",
            rollbackError
          );
        }

        throw insertError;
      }

      return respond({
        success: true,
        message: "User created successfully",
        user: {
          id: data.user.id,
          email: data.user.email,
          role,
        },
      });
    }

    // CHANGE PASSWORD
    if (action === "password") {
      if (!userId || !password) {
        return respond(
          { error: "User ID and password are required" },
          400
        );
      }

      if (password.length < 8) {
        return respond(
          { error: "Password must contain at least 8 characters" },
          400
        );
      }

      const { data, error } =
        await supabaseAdmin.auth.admin.updateUserById(
          userId,
          { password }
        );

      if (error) {
        return respond({ error: error.message }, 400);
      }

      return respond({
        success: true,
        message: "Password updated successfully",
      });
    }

    // CHANGE USER ROLE
    if (action === "role") {
      if (!userId || !role) {
        return respond(
          { error: "User ID and role are required" },
          400
        );
      }

      if (!["admin", "editor"].includes(role)) {
        return respond({ error: "Invalid role" }, 400);
      }

      // Prevent accidental removal of your own admin role.
      if (userId === user.id && role !== "admin") {
        return respond(
          { error: "You cannot remove your own admin role" },
          400
        );
      }

      const { data, error } = await supabaseAdmin
        .from("profiles")
        .update({ role })
        .eq("id", userId)
        .select("id, role")
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        return respond(
          { error: "User profile not found" },
          404
        );
      }

      return respond({
        success: true,
        message: "User role updated successfully",
        user: data,
      });
    }

    return respond({ error: "Invalid action" }, 400);

  } catch (error) {
    console.error("Admin function error:", error);

    return respond(
      {
        error:
          error instanceof Error
            ? error.message
            : "Internal server error",
      },
      500
    );
  }
});
