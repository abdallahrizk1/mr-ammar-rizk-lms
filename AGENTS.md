# Project-Specific Rules & Workspace Isolation

## Supabase Project Binding
- **Project Name**: `ammar_rizk_منصه اونلاين`
- **Project Ref**: `icgggnrrtkaoqsfbwqnf`
- **Organization ID**: `gksqrwulkeckknpjmakr`
- **Region**: `eu-west-1`

### Strict Security & Isolation Directives:
1. **Zero Cross-Project Contamination**: This workspace is bound exclusively to Supabase Project `icgggnrrtkaoqsfbwqnf` (`ammar_rizk_منصه اونلاين`). Never read, write, scan, or query any other project directory, external workspace, or Supabase project reference on this machine.
2. **Project-Local Credentials Only (`.env.local`)**:
   - `SUPABASE_ACCESS_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_SECRET` are stored **strictly** inside this repository's gitignored `.env.local` file.
   - Never store `SUPABASE_ACCESS_TOKEN` globally in Windows user/system environment variables, shared MCP configs, or any other application's directory.
   - Never hardcode raw tokens or keys inside `.ts`, `.tsx`, `.mjs`, `.json`, or `.md` files.
3. **Student Mistakes Bank Isolation**: The table `public.student_mistakes_bank` belongs exclusively to `icgggnrrtkaoqsfbwqnf` and must strictly link only to internal tables (`profiles`, `exam_questions`, `exams`).
4. **Database Migrations & Changes**: All schema modifications, RPCs, Auth configurations, and RLS policies must apply solely to `icgggnrrtkaoqsfbwqnf`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
