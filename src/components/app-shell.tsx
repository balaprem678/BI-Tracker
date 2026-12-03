import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  Clock,
  DollarSign,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  X,
  CheckCircle2,
  ArrowRight,
  MapPin,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { type SessionInfo, checkMyAccountStatus, getSessionInfo } from "@/lib/tracker.functions";
import { getPendingLeaveNotifications } from "@/lib/leave.functions";
import {
  acknowledgeAllLocationAlerts,
  acknowledgeLocationAlert,
  getAdminLocationAlerts,
  type LocationAlertItem,
} from "@/lib/alerts.functions";
import { AdminSearchBar } from "@/components/admin-search-bar";
import { EmployeeLocationWatcher } from "@/components/employee-location-watcher";
import { isWithinOfficeHoursIst } from "@/lib/location";

export function AppShell({
  session: propSession,
  title,
  children,
}: {
  session?: SessionInfo;
  title?: string;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const getSessionFn = useServerFn(getSessionInfo);
  const getPendingNotifsFn = useServerFn(getPendingLeaveNotifications);
  const getLocationAlertsFn = useServerFn(getAdminLocationAlerts);
  const ackAlertFn = useServerFn(acknowledgeLocationAlert);
  const ackAllAlertsFn = useServerFn(acknowledgeAllLocationAlerts);
  const checkStatusFn = useServerFn(checkMyAccountStatus);

  const internalSessionQuery = useQuery({
    queryKey: ["session"],
    queryFn: () => getSessionFn({}),
    enabled: !propSession,
  });

  const session = propSession || internalSessionQuery.data;

  const signOut = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }, [navigate, queryClient]);

  const forceDeactivatedSignOut = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    toast.error("Your account has been deactivated by an administrator.", {
      duration: 8000,
    });
    navigate({ to: "/auth", search: { deactivated: "true" }, replace: true });
  }, [navigate, queryClient]);

  // Periodic heartbeat: check account active status every 4 seconds
  const { data: statusData, error: statusError } = useQuery({
    queryKey: ["my-account-status"],
    queryFn: () => checkStatusFn({}),
    refetchInterval: 4000,
    retry: false,
  });

  // Supabase real-time subscription for immediate sub-second deactivation detection
  useEffect(() => {
    if (!session?.userId || typeof supabase.channel !== "function") return;

    const channel = supabase
      .channel(`profile-status-${session.userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${session.userId}`,
        },
        (payload: any) => {
          if (payload.new && payload.new.is_active === false) {
            forceDeactivatedSignOut();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.userId, forceDeactivatedSignOut]);

  // Handle deactivated status from session or heartbeat response
  useEffect(() => {
    if (session?.isActive === false) {
      forceDeactivatedSignOut();
      return;
    }
    if (statusData && statusData.isActive === false) {
      forceDeactivatedSignOut();
      return;
    }
    if (statusError) {
      const errStr = String(statusError);
      if (errStr.includes("ACCOUNT_DEACTIVATED") || errStr.includes("deactivated")) {
        forceDeactivatedSignOut();
      }
    }
  }, [session?.isActive, statusData, statusError, forceDeactivatedSignOut]);

  // Real-time Pending Leave & Location Movement Notifications (for Admins only)
  const isAdmin = session?.role === "admin";
  const prevCountRef = useRef<number | null>(null);
  const shownAlertIdsRef = useRef<Set<string>>(new Set());
  const [popupAlert, setPopupAlert] = useState<LocationAlertItem | null>(null);

  const { data: notifData } = useQuery({
    queryKey: ["pending-leave-notifications"],
    queryFn: () => getPendingNotifsFn({}),
    enabled: isAdmin,
    refetchInterval: 6000, // Poll every 6 seconds
  });

  const { data: locationAlertsData } = useQuery({
    queryKey: ["admin-location-alerts"],
    queryFn: () => getLocationAlertsFn({}),
    enabled: isAdmin,
    refetchInterval: 6000,
  });

  const pendingCount = notifData?.pendingCount ?? 0;
  const recentPending = notifData?.recentPending ?? [];
  const locationAlerts = locationAlertsData?.alerts ?? [];
  const unreadLocationCount = locationAlertsData?.unreadCount ?? 0;
  const totalNotifCount = pendingCount + unreadLocationCount;

  // Trigger real-time popup + toast when a new 500m+ movement alert arrives (Admins only, 9 AM - 5 PM IST)
  useEffect(() => {
    if (!isAdmin) return;
    if (!isWithinOfficeHoursIst()) {
      if (popupAlert) setPopupAlert(null);
      return;
    }
    if (locationAlerts.length === 0) return;

    const newestUnshown = locationAlerts.find((a) => !shownAlertIdsRef.current.has(a.id));
    if (newestUnshown) {
      for (const a of locationAlerts) {
        shownAlertIdsRef.current.add(a.id);
      }
      setPopupAlert(newestUnshown);
      const distLabel =
        newestUnshown.distance_meters >= 1000
          ? `${(newestUnshown.distance_meters / 1000).toFixed(2)} km`
          : `${newestUnshown.distance_meters}m`;
      toast.warning(
        `📍 Movement Alert: ${newestUnshown.employee_name} moved ${distLabel} away from check-in`,
        {
          description: newestUnshown.current_location_name || "Outside 500m radius",
          duration: 8000,
        },
      );
    }
  }, [isAdmin, locationAlerts]);

  // Supabase Realtime subscription for immediate 500m+ alert delivery
  useEffect(() => {
    if (!isAdmin || typeof supabase.channel !== "function") return;

    const channel = supabase
      .channel("admin-location-alerts-realtime")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "location_alerts",
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["admin-location-alerts"] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isAdmin, queryClient]);

  const handleAcknowledgeAlert = useCallback(
    async (id: string) => {
      await ackAlertFn({ data: { id } });
      if (popupAlert?.id === id) setPopupAlert(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-location-alerts"] });
    },
    [ackAlertFn, popupAlert, queryClient],
  );

  const handleAcknowledgeAllAlerts = useCallback(async () => {
    await ackAllAlertsFn({});
    setPopupAlert(null);
    await queryClient.invalidateQueries({ queryKey: ["admin-location-alerts"] });
  }, [ackAllAlertsFn, queryClient]);

  // Trigger real-time toast alert when new leave request arrives
  useEffect(() => {
    if (!isAdmin || !notifData) return;

    if (prevCountRef.current !== null && pendingCount > prevCountRef.current) {
      const newest = recentPending[0];
      toast.info(
        `🔔 New Leave Request: ${newest?.employee_name || "An employee"} requested ${newest?.leave_type || "time off"}`,
        {
          description: `${newest?.start_date} to ${newest?.end_date}`,
          action: {
            label: "Review",
            onClick: () => navigate({ to: "/admin/leave" }),
          },
          duration: 7000,
        },
      );
    }
    prevCountRef.current = pendingCount;
  }, [pendingCount, recentPending, isAdmin, navigate, notifData]);

  // Close notifications dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    if (notifOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [notifOpen]);

  useEffect(() => {
    const now = new Date();
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);

    const msUntilDayEnd = endOfDay.getTime() - now.getTime();
    const waitMs = msUntilDayEnd > 0 ? msUntilDayEnd : 0;

    const timer = window.setTimeout(() => {
      void signOut();
    }, waitMs);

    return () => window.clearTimeout(timer);
  }, [session?.userId, signOut]);

  const role = session?.role;
  const canAccessProjects = role === "admin" || role === "sub_admin" || Boolean(session?.canManageProjects);

  const nav =
    role === "sub_admin"
      ? [{ to: "/project", label: "Project Management", icon: FolderKanban }]
      : role === "admin"
        ? [
            { to: "/admin", label: "Admin Panel", icon: ShieldCheck },
            { to: "/admin/leave", label: "Leave Requests", icon: CalendarDays, badge: pendingCount > 0 ? pendingCount : undefined },
            { to: "/admin/salary", label: "Salary / Payroll", icon: DollarSign },
            { to: "/team", label: "IT Team", icon: Users },
            { to: "/bi-staff", label: "BI Staff", icon: UserRound },
            { to: "/project", label: "Project Management", icon: FolderKanban },
            { to: "/settings", label: "Setting", icon: Settings },
          ]
        : [
            { to: "/dashboard", label: "Dashboard", icon: Clock },
            ...(canAccessProjects ? [{ to: "/project", label: "Project Management", icon: FolderKanban }] : []),
            { to: "/leave", label: "Leave", icon: CalendarDays },
            { to: "/settings", label: "Setting", icon: Settings },
          ];

  const tabs =
    role === "sub_admin"
      ? [{ to: "/project", label: "Project Management", icon: FolderKanban }]
      : role === "admin"
        ? [
            { to: "/admin", label: "Admin Panel", icon: ShieldCheck },
            { to: "/admin/leave", label: "Leaves", icon: CalendarDays, badge: pendingCount > 0 ? pendingCount : undefined },
            { to: "/admin/salary", label: "Salary", icon: DollarSign },
            { to: "/team", label: "IT Team", icon: Users },
            { to: "/bi-staff", label: "BI Staff", icon: UserRound },
            { to: "/project", label: "Project Management", icon: FolderKanban },
          ]
        : [
            { to: "/dashboard", label: "My Shift", icon: Clock },
            ...(canAccessProjects ? [{ to: "/project", label: "Project Management", icon: FolderKanban }] : []),
            { to: "/leave", label: "Leave", icon: CalendarDays },
          ];

  const initials =
    ((session?.fullName || session?.email || "U"))
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "U";

  const sidebar = (
    <div className="flex h-full flex-col gap-2 border-r border-border bg-sidebar p-3">
      <div className="flex items-center gap-2 px-1 py-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
          <LayoutGrid className="size-4" />
        </span>
        {!collapsed && (
          <div className="min-w-0">
            <span className="block truncate font-display text-base font-semibold tracking-tight leading-tight">
              BMS
            </span>
            <span className="block truncate text-[10px] text-muted-foreground leading-tight">
              Bharathi Management System
            </span>
          </div>
        )}
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="ml-auto hidden size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:grid"
        >
          {collapsed ? <Menu className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Close sidebar"
          className="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:hidden"
        >
          <X className="size-4" />
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {nav.map((item) => {
          const active = pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              title={item.label}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                active
                  ? "bg-secondary font-medium text-foreground"
                  : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
              } ${collapsed ? "justify-center px-2" : ""}`}
            >
              <div className="relative">
                <item.icon className="size-4 shrink-0" />
                {item.badge !== undefined && item.badge > 0 && collapsed && (
                  <span className="absolute -right-1 -top-1 size-2 rounded-full bg-destructive" />
                )}
              </div>
              {!collapsed && (
                <div className="flex flex-1 items-center justify-between">
                  <span className="truncate">{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-full bg-destructive px-1.5 py-0.2 text-[10px] font-bold text-destructive-foreground">
                      {item.badge}
                    </span>
                  )}
                </div>
              )}
            </Link>
          );
        })}
      </nav>

      <button
        onClick={signOut}
        title="Logout"
        className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-destructive ${
          collapsed ? "justify-center px-2" : ""
        }`}
      >
        <LogOut className="size-4 shrink-0" />
        {!collapsed && <span>Logout</span>}
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside
        className={`hidden shrink-0 xl:block ${collapsed ? "w-[4.5rem]" : "w-64"} transition-[width] duration-200`}
      >
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <div
            className="absolute inset-0 bg-foreground/30"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 left-0 w-64">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open sidebar"
              className="grid size-9 place-items-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:hidden"
            >
              <Menu className="size-4" />
            </button>

            <nav className="hidden shrink-0 items-center gap-1 rounded-md border border-border bg-secondary/40 p-1 xl:flex">
              {tabs.map((tab) => {
                const active = pathname.startsWith(tab.to);
                return (
                  <Link
                    key={tab.to}
                    to={tab.to}
                    aria-label={tab.label}
                    title={tab.label}
                    className={`flex items-center gap-2 rounded px-1.5 py-1.5 sm:px-1.5 text-xs font-medium transition-colors  sm:text-sm ${
                      active
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <tab.icon className="size-4 shrink-0" />
                    <span className="hidden whitespace-nowrap 2xl:inline">{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span className="ml-0.5 rounded-full bg-destructive px-1.5 py-0.2 text-[10px] font-bold text-destructive-foreground">
                        {tab.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* ADMIN TOP BAR SEARCH */}
            {isAdmin && (
              <div className="mx-2 hidden md:block flex-1 min-w-[180px] max-w-xs lg:max-w-sm xl:max-w-md">
                <AdminSearchBar />
              </div>
            )}

            <div className="ml-auto flex items-center gap-2.5">
              {/* MOBILE SEARCH TOGGLE */}
              {isAdmin && (
                <button
                  onClick={() => setMobileSearchOpen((o) => !o)}
                  aria-label="Search"
                  title="Search employees, leaves, projects"
                  className={`relative grid size-9 place-items-center rounded-md border text-muted-foreground transition-all hover:bg-secondary hover:text-foreground md:hidden ${
                    mobileSearchOpen
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card"
                  }`}
                >
                  <Search className="size-4" />
                </button>
              )}
              {/* ADMIN REALTIME NOTIFICATION BELL */}
              {isAdmin && (
                <div className="relative" ref={notifRef}>
                  <button
                    onClick={() => setNotifOpen((o) => !o)}
                    aria-label="Notifications"
                    className="relative grid size-9 place-items-center rounded-md border border-border bg-card text-muted-foreground transition-all hover:bg-secondary hover:text-foreground"
                  >
                    <Bell className="size-4" />
                    {totalNotifCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground animate-bounce">
                        {totalNotifCount}
                      </span>
                    )}
                  </button>

                  {/* NOTIFICATIONS DROPDOWN POPOVER */}
                  {notifOpen && (
                    <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl border border-border bg-card p-4 shadow-2xl z-50 animate-in fade-in slide-in-from-top-2">
                      <div className="flex items-center justify-between border-b border-border/60 pb-3">
                        <div className="flex items-center gap-2">
                          <Bell className="size-4 text-primary" />
                          <h4 className="text-sm font-bold text-foreground">
                            Admin Notifications
                          </h4>
                        </div>
                        {totalNotifCount > 0 ? (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                            {totalNotifCount} Unread
                          </span>
                        ) : (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            All Caught Up
                          </span>
                        )}
                      </div>

                      {locationAlerts.length > 0 && (
                        <div className="border-b border-border/60 py-2">
                          <div className="flex items-center justify-between px-1 pb-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-destructive flex items-center gap-1">
                              <AlertTriangle className="size-3" />
                              500m+ Movement Alerts ({unreadLocationCount})
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleAcknowledgeAllAlerts()}
                              className="text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                            >
                              Clear all
                            </button>
                          </div>
                          <div className="max-h-44 space-y-1.5 overflow-y-auto">
                            {locationAlerts.map((alert) => {
                              const distLabel =
                                alert.distance_meters >= 1000
                                  ? `${(alert.distance_meters / 1000).toFixed(2)} km`
                                  : `${alert.distance_meters}m`;
                              return (
                                <div
                                  key={alert.id}
                                  className="rounded-lg border border-destructive/25 bg-destructive/5 p-2 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-foreground truncate">
                                      {alert.employee_name}
                                    </span>
                                    <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-destructive shrink-0">
                                      {distLabel} away
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                                    📍 {alert.current_location_name || "Location updated"}
                                  </p>
                                  <div className="mt-1.5 flex items-center justify-between text-[10px]">
                                    <a
                                      href={`https://www.google.com/maps?q=${alert.current_lat},${alert.current_lng}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                    >
                                      Open Map <ExternalLink className="size-2.5" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => void handleAcknowledgeAlert(alert.id)}
                                      className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                                    >
                                      Acknowledge
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="max-h-72 divide-y divide-border/40 overflow-y-auto py-2">
                        {recentPending.length === 0 ? (
                          <div className="py-8 text-center text-xs text-muted-foreground">
                            No pending leave requests right now.
                          </div>
                        ) : (
                          recentPending.map((item) => (
                            <div
                              key={item.id}
                              className="group flex flex-col gap-1 py-2.5 transition-colors hover:bg-muted/30 rounded-lg px-2"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-foreground">
                                  {item.employee_name}
                                </span>
                                <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground">
                                  {item.leave_type}
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground line-clamp-1">
                                {item.reason || "No reason specified"}
                              </p>
                              <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                                <span>
                                  {item.start_date} → {item.end_date}
                                </span>
                                <Link
                                  to="/admin/leave"
                                  onClick={() => setNotifOpen(false)}
                                  className="font-semibold text-primary hover:underline"
                                >
                                  Review Request →
                                </Link>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="border-t border-border/60 pt-2 text-center">
                        <Link
                          to="/admin/leave"
                          onClick={() => setNotifOpen(false)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          View All Leave Requests
                          <ArrowRight className="size-3" />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* USER PROFILE BUTTON / BADGE */}
              {session?.role === "employee" ? (
                <Link
                  to="/profile"
                  title="My Profile"
                  className="flex min-w-0 items-center gap-3 rounded-md border border-border px-2 py-1.5 transition-colors hover:bg-secondary"
                >
                  <div className="hidden min-w-0 text-right sm:block">
                    <p className="truncate text-sm leading-tight">
                      {session?.fullName || session?.email}
                    </p>
                    <p className="text-xs uppercase tracking-widest text-primary">
                      {session?.role}
                    </p>
                  </div>
                  {session?.photoUrl ? (
                    <img
                      src={session.photoUrl}
                      alt={session?.fullName || session?.email || "Profile"}
                      className="size-8 shrink-0 rounded-full object-cover border border-primary/20 shadow-xs"
                    />
                  ) : (
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                      {initials}
                    </span>
                  )}
                  <UserRound className="size-4 shrink-0 text-muted-foreground sm:hidden" />
                </Link>
              ) : session ? (
                <div
                  title={`${session.fullName || session.email} (${session.role === "sub_admin" ? "Sub Admin" : "Admin"})`}
                  className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-card/60 px-2.5 py-1.5"
                >
                  <div className="hidden min-w-0 text-right sm:block">
                    <p className="truncate text-sm font-medium leading-tight">
                      {session.fullName || session.email}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
                      {session.role === "sub_admin" ? "SUB ADMIN" : "ADMIN"}
                    </p>
                  </div>
                  {session.photoUrl ? (
                    <img
                      src={session.photoUrl}
                      alt={session.fullName || session.email || "Profile"}
                      className="size-8 shrink-0 rounded-full object-cover border border-primary/20 shadow-xs"
                    />
                  ) : (
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                      {initials}
                    </span>
                  )}
                </div>
              ) : (
                <div className="size-8 shrink-0 rounded-full bg-muted animate-pulse" />
              )}
            </div>
          </div>

          {/* MOBILE EXPANDED SEARCH BAR FOR ADMINS */}
          {isAdmin && mobileSearchOpen && (
            <div className="border-t border-border bg-background/95 px-4 py-2.5 backdrop-blur md:hidden animate-in slide-in-from-top-1">
              <AdminSearchBar
                autoFocus
                onClose={() => setMobileSearchOpen(false)}
                placeholder="Search employees, leaves, projects..."
              />
            </div>
          )}
        </header>
        <main className="app-shell-content mx-auto w-full px-4 py-5 sm:px-6 sm:py-7 xl:px-8 xl:py-8 2xl:px-10">
          {children}
        </main>
      </div>

      {/* Background GPS movement tracker for clocked-in employees */}
      <EmployeeLocationWatcher session={session} />

      {/* Admin-only 500m+ Movement Alert Popup */}
      {isAdmin && popupAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-xl border border-destructive/40 bg-card p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-destructive/15 text-destructive">
                  <AlertTriangle className="size-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Employee Moved 500m+ Away
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Geofence movement alert ·{" "}
                    {new Date(popupAlert.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPopupAlert(null)}
                aria-label="Close popup"
                className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 rounded-lg border border-border bg-secondary/30 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground text-sm">
                  {popupAlert.employee_name}
                </span>
                <span className="rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs font-bold text-destructive">
                  {popupAlert.distance_meters >= 1000
                    ? `${(popupAlert.distance_meters / 1000).toFixed(2)} km away`
                    : `${popupAlert.distance_meters}m away`}
                </span>
              </div>
              {popupAlert.department && (
                <p className="text-[11px] text-muted-foreground">
                  {popupAlert.job_title ? `${popupAlert.job_title} · ` : ""}
                  {popupAlert.department}
                </p>
              )}
              <div className="space-y-1.5 pt-1 border-t border-border/60">
                <p className="text-[11px] text-muted-foreground">
                  <span className="font-semibold text-foreground">Check-In:</span>{" "}
                  {popupAlert.checkin_location_name || "Recorded check-in point"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  <span className="font-semibold text-destructive">Current:</span>{" "}
                  {popupAlert.current_location_name ||
                    `${popupAlert.current_lat.toFixed(4)}°, ${popupAlert.current_lng.toFixed(4)}°`}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <a
                href={`https://www.google.com/maps?q=${popupAlert.current_lat},${popupAlert.current_lng}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
              >
                <MapPin className="size-3.5 text-primary" />
                Open Map
                <ExternalLink className="size-3" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setPopupAlert(null);
                  navigate({ to: "/team" });
                }}
                className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
              >
                View Team
              </button>
              <button
                type="button"
                onClick={() => void handleAcknowledgeAlert(popupAlert.id)}
                className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Acknowledge
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function Panel({
  title,
  hint,
  action,
  children,
  className = "",
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {title}
          </h2>
          {hint && <p className="mt-1 text-sm text-muted-foreground/80">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  suffix,
  breakdown,
}: {
  label: string;
  value: string | number;
  suffix?: string;
  breakdown?: React.ReactNode;
}) {
  return (
    <div className="panel p-4 shadow-[0_12px_28px_rgba(15,23,42,0.06)] transition-transform duration-200 hover:-translate-y-0.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="stat-number mt-3 text-4xl font-bold tracking-tight text-foreground sm:text-[2.5rem]">
        {value}
        {suffix && <span className="ml-1 text-base font-medium text-muted-foreground">{suffix}</span>}
      </p>
      {breakdown && <div className="mt-3 text-xs font-medium text-muted-foreground">{breakdown}</div>}
    </div>
  );
}
