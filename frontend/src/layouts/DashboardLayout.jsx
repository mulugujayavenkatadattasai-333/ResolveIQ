import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  MessageSquare,
  Ticket,
  Users,
  BrainCircuit,
  BarChart3,
  Settings,
  Bell,
  ChevronDown,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { resolveApi } from '../services/api';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/support', label: 'Customer Support', icon: MessageSquare },
  { to: '/tickets', label: 'Tickets', icon: Ticket },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/memory', label: 'Memory Insights', icon: BrainCircuit },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const WORKSPACES = [
  { id: 'prod', name: 'Global Support Ops', region: 'US / EU' },
  { id: 'enterprise', name: 'Enterprise Priority Desk', region: 'SLA 15m' },
];

export function DashboardLayout({ title, description, actions = null, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [workspace, setWorkspace] = useState(WORKSPACES[0]);
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const [openTicketCount, setOpenTicketCount] = useState(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setSidebarOpen(false);
    setNotificationsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let mounted = true;
    async function loadChromeStatus() {
      try {
        const [healthRes, analyticsRes] = await Promise.all([
          resolveApi.getHealth().catch((e) => e?.response?.data || null),
          resolveApi.getAnalytics({ range: 'all' }).catch(() => null),
        ]);
        if (!mounted) return;
        if (healthRes) setHealth(healthRes);
        if (analyticsRes?.kpis) setOpenTicketCount(analyticsRes.kpis.openTickets);
      } catch {
        // Silent; page content handles detailed status
      }
    }
    loadChromeStatus();
    return () => {
      mounted = false;
    };
  }, [location.pathname]);

  const dbConnected = Boolean(health?.services?.postgres?.connected);
  const hindsightConnected = Boolean(health?.services?.hindsight?.connected);
  const groqConnected = Boolean(health?.services?.groq?.connected);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#161A1D] text-[#C8CFD4]">
      {/* Brand Wordmark */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-[#2A3136]">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-[#1E5645] flex items-center justify-center text-white">
            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current" strokeWidth="2.1">
              <path d="M5 12h6m4 0h4M12 5v6m0 4v4" strokeLinecap="round" />
              <circle cx="12" cy="12" r="2.2" className="fill-current" />
            </svg>
          </div>
          <div className="leading-tight">
            <span className="text-[14px] font-semibold tracking-tight text-white">ResolveIQ</span>
            <span className="block text-[10px] text-[#8A949C] tracking-wide uppercase">
              Support Intelligence
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 text-[#8A949C] hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Workspace Selector */}
      <div className="px-3 pt-3 pb-2 relative">
        <button
          type="button"
          onClick={() => setWsDropdownOpen((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded bg-[#21272B] hover:bg-[#283035] border border-[#2A3136] text-left transition-colors"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white truncate">{workspace.name}</p>
            <p className="text-[10px] text-[#8A949C]">{workspace.region}</p>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-[#8A949C] shrink-0" />
        </button>

        {wsDropdownOpen && (
          <div className="absolute left-3 right-3 mt-1 z-30 bg-[#21272B] border border-[#2A3136] rounded shadow-sm py-1">
            {WORKSPACES.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => {
                  setWorkspace(ws);
                  setWsDropdownOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 text-xs hover:bg-[#283035] ${
                  ws.id === workspace.id ? 'text-white font-medium' : 'text-[#C8CFD4]'
                }`}
              >
                <div>{ws.name}</div>
                <div className="text-[10px] text-[#8A949C]">{ws.region}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) =>
                `flex items-center justify-between px-2.5 py-2 rounded text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#1E5645] text-white'
                    : 'text-[#C8CFD4] hover:bg-[#21272B] hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.to === '/tickets' && openTicketCount !== null && openTicketCount > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/25 text-white/90 font-mono">
                  {openTicketCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Live Infrastructure Status Summary */}
      <div className="px-3 py-2.5 border-t border-[#2A3136] text-[11px] space-y-1.5">
        <div className="text-[10px] uppercase tracking-wider text-[#8A949C] font-medium">
          System Services
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#C8CFD4]">PostgreSQL</span>
          <span
            className={`inline-flex items-center gap-1 ${
              dbConnected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                dbConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {dbConnected ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#C8CFD4]">Hindsight</span>
          <span
            className={`inline-flex items-center gap-1 ${
              hindsightConnected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                hindsightConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {hindsightConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#C8CFD4]">Groq AI</span>
          <span
            className={`inline-flex items-center gap-1 ${
              groqConnected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                groqConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {groqConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
      </div>

      {/* User Profile */}
      <div className="px-3 py-3 border-t border-[#2A3136] flex items-center gap-2.5">
        <div className="w-8 h-8 rounded bg-[#283035] border border-[#343E45] flex items-center justify-center text-xs font-semibold text-white shrink-0">
          MC
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-white truncate">Maya Chen</p>
          <p className="text-[11px] text-[#8A949C] truncate">Senior Support Engineer</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F7F5] text-[#181A1B]">
      {/* Fixed Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 fixed inset-y-0 left-0 z-30 border-r border-[#2A3136]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-xs h-full z-50">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-[#E4E5E1]">
          <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-1.5 rounded border border-[#E4E5E1] text-[#52585E] hover:text-[#181A1B]"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-[15px] font-semibold text-[#181A1B] truncate">{title}</h1>
                {description && (
                  <p className="text-xs text-[#52585E] truncate hidden sm:block">{description}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {actions}

              {/* Notification Indicator */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((v) => !v)}
                  className="relative p-2 rounded border border-[#E4E5E1] bg-white text-[#52585E] hover:text-[#181A1B] hover:bg-[#F7F7F5] transition-colors"
                  aria-label="System notifications"
                >
                  <Bell className="w-4 h-4" />
                  {(openTicketCount > 0 || !dbConnected || !hindsightConnected || !groqConnected) && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#1E5645]" />
                  )}
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 mt-1.5 w-80 bg-white border border-[#E4E5E1] rounded-md shadow-sm p-3 z-40 text-xs">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E4E5E1]">
                      <span className="font-semibold text-[#181A1B]">Operations & Health</span>
                      <Link
                        to="/settings"
                        className="text-[#1E5645] hover:underline font-medium"
                      >
                        Configure
                      </Link>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-start gap-2">
                        {dbConnected ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-amber-700 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <p className="font-medium text-[#181A1B]">
                            PostgreSQL {dbConnected ? 'Connected' : 'Unavailable'}
                          </p>
                          <p className="text-[#52585E]">
                            {dbConnected
                              ? `${openTicketCount ?? 0} open ticket(s) in queue.`
                              : 'Start PostgreSQL and set DATABASE_URL.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        {hindsightConnected ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-amber-700 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <p className="font-medium text-[#181A1B]">
                            Hindsight: {hindsightConnected ? 'Connected' : 'Disconnected'}
                          </p>
                          <p className="text-[#52585E]">
                            {hindsightConnected
                              ? `API v${health?.services?.hindsight?.apiVersion}`
                              : health?.services?.hindsight?.error || 'Configure Hindsight Cloud in backend/.env.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        {groqConnected ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-amber-700 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <p className="font-medium text-[#181A1B]">
                            Groq: {groqConnected ? 'Connected' : 'Disconnected'}
                          </p>
                          <p className="text-[#52585E]">
                            Model: <span className="font-mono">{health?.services?.groq?.model || 'llama-3.3-70b-versatile'}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

