import { AnimatePresence, motion } from 'framer-motion';
import { TerminalShell } from './components/layout/TerminalShell';
import { TerminalProvider } from './context/TerminalContext';
import { useTerminal } from './context/terminalStore';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CalendarPage } from './pages/CalendarPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { JournalPage } from './pages/JournalPage';
import { MonthlyReviewPage } from './pages/MonthlyReviewPage';
import { RiskPage } from './pages/RiskPage';
import { SettingsPage } from './pages/SettingsPage';
import { TradesPage } from './pages/TradesPage';

function ActivePageRouter() {
  const { activePage } = useTerminal();

  const renderPage = () => {
    switch (activePage) {
      case 'command-center':
        return <CommandCenterPage />;
      case 'trades':
        return <TradesPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'monthly-review':
        return <MonthlyReviewPage />;
      case 'journal':
        return <JournalPage />;
      case 'risk':
        return <RiskPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={activePage}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
      >
        {renderPage()}
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <TerminalProvider>
      <TerminalShell>
        <ActivePageRouter />
      </TerminalShell>
    </TerminalProvider>
  );
}
