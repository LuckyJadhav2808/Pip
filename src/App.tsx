import { Suspense, lazy } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/AppShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Pip } from "@/components/Pip";
import { Skeletons } from "@/components/ui";
import { ChatScreen } from "@/features/chat/ChatScreen";

const BoardsScreen = lazy(() => import("@/features/boards/BoardsScreen").then((m) => ({ default: m.BoardsScreen })));
const BoardView = lazy(() => import("@/features/boards/BoardView").then((m) => ({ default: m.BoardView })));
const SpacesScreen = lazy(() => import("@/features/spaces/SpacesScreen").then((m) => ({ default: m.SpacesScreen })));
const SpaceView = lazy(() => import("@/features/spaces/SpaceView").then((m) => ({ default: m.SpaceView })));
const PlanScreen = lazy(() => import("@/features/plan/PlanScreen").then((m) => ({ default: m.PlanScreen })));
const FocusScreen = lazy(() => import("@/features/focus/FocusScreen").then((m) => ({ default: m.FocusScreen })));
const SpinScreen = lazy(() => import("@/features/spin/SpinScreen").then((m) => ({ default: m.SpinScreen })));
const SearchScreen = lazy(() => import("@/features/search/SearchScreen").then((m) => ({ default: m.SearchScreen })));
const CalendarScreen = lazy(() => import("@/features/calendar/CalendarScreen").then((m) => ({ default: m.CalendarScreen })));
const TagsScreen = lazy(() => import("@/features/tags/TagsScreen").then((m) => ({ default: m.TagsScreen })));
const ArchiveScreen = lazy(() => import("@/features/archive/ArchiveScreen").then((m) => ({ default: m.ArchiveScreen })));
const MeScreen = lazy(() => import("@/features/me/MeScreen").then((m) => ({ default: m.MeScreen })));
const SettingsScreen = lazy(() => import("@/features/settings/SettingsScreen").then((m) => ({ default: m.SettingsScreen })));
const ProfileSecurityScreen = lazy(() =>
  import("@/features/security/ProfileSecurityScreen").then((m) => ({ default: m.ProfileSecurityScreen })),
);
const ProScreen = lazy(() => import("@/features/pro/ProScreen").then((m) => ({ default: m.ProScreen })));
const DesignScreen = lazy(() => import("@/features/design/DesignScreen").then((m) => ({ default: m.DesignScreen })));

function RouteFallback() {
  return (
    <main className="px-4 pt-12">
      <Skeletons n={3} h={72} />
    </main>
  );
}

function NotFoundScreen() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col items-center justify-center gap-4 px-8 text-center">
      <Pip mood="thinking" size={100} />
      <h1 className="h1">Lost in the pastel</h1>
      <p className="text-ink2">That page isn&apos;t here.</p>
      <Link to="/" className="btn btn-primary">
        Back to chat
      </Link>
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppShell>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<ChatScreen />} />
              <Route path="/boards" element={<BoardsScreen />} />
              <Route path="/boards/:id" element={<BoardView />} />
              <Route path="/spaces" element={<SpacesScreen />} />
              <Route path="/spaces/:id" element={<SpaceView />} />
              <Route path="/plan" element={<PlanScreen />} />
              <Route path="/focus" element={<FocusScreen />} />
              <Route path="/spin" element={<SpinScreen />} />
              <Route path="/search" element={<SearchScreen />} />
              <Route path="/calendar" element={<CalendarScreen />} />
              <Route path="/tags" element={<TagsScreen />} />
              <Route path="/archive" element={<ArchiveScreen />} />
              <Route path="/me" element={<MeScreen />} />
              <Route path="/settings" element={<SettingsScreen />} />
              <Route path="/security" element={<ProfileSecurityScreen />} />
              <Route path="/pro" element={<ProScreen />} />
              {import.meta.env.DEV && <Route path="/design" element={<DesignScreen />} />}
              <Route path="*" element={<NotFoundScreen />} />
            </Routes>
          </Suspense>
        </AppShell>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
