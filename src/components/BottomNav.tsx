import { FileText, Mic, Settings } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";

export function BottomNav() {
  const { pathname } = useLocation();
  const isNotesActive = pathname === "/" || pathname.startsWith("/note/");

  return (
    <nav
      aria-label="Primary navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200/80 bg-white/92 backdrop-blur-md"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-3 items-center px-4">
        <NavLink
          to="/"
          aria-current={isNotesActive ? "page" : undefined}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1 transition-colors whitespace-nowrap ${
            isNotesActive
              ? "text-[#0F523E]"
              : "text-[#525E58] hover:text-[#111815]"
          }`}
        >
          <FileText
            className="h-5 w-5"
            strokeWidth={isNotesActive ? 2.25 : 1.75}
            aria-hidden="true"
          />
          <span className="text-[11px] font-semibold tracking-tight">
            Notes
          </span>
        </NavLink>

        <div className="flex items-center justify-center">
          <NavLink
            to="/record"
            className={({ isActive }) =>
              `flex min-h-[52px] min-w-[116px] items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-sm transition-all active:scale-[0.97] whitespace-nowrap ${
                isActive
                  ? "bg-[#0B3F30] text-white ring-2 ring-[#0F523E]/30 ring-offset-2 ring-offset-white"
                  : "bg-[#0F523E] text-white hover:bg-[#0B3F30]"
              }`
            }
          >
            <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Record</span>
          </NavLink>
        </div>

        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1 transition-colors whitespace-nowrap ${
              isActive
                ? "text-[#0F523E]"
                : "text-[#525E58] hover:text-[#111815]"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Settings
                className="h-5 w-5"
                strokeWidth={isActive ? 2.25 : 1.75}
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold tracking-tight">
                Settings
              </span>
            </>
          )}
        </NavLink>
      </div>
    </nav>
  );
}
