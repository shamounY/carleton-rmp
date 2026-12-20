import { useState, useEffect } from 'react'
import './App.css'
import icon128 from '/assets/icons/icon128.png'
import darkmodeLogo from '/assets/icons/darkmode-logo.png'
import { DEFAULT_SETTINGS, Settings } from './shared/storage'

const FEATURES: [keyof Settings, string][] = [
  ['rmp', 'RateMyProfessors ratings'],
  ['conflicts', 'Flag schedule conflicts'],
  ['filters', 'Filter and sort bar'],
  ['details', 'Inline course details'],
  ['calendarExport', 'Calendar export (.ics)'],
  ['termView', 'Term view'],
  ['buildings', 'Building map links'],
]

function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /** A feature was switched; open Central pages only pick it up when reloaded. */
  const [changed, setChanged] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    chrome.storage.local.get(['settings'], (result) => {
      if (result.settings) setSettings({ ...DEFAULT_SETTINGS, ...result.settings });
    });

    // Load saved theme preference
    chrome.storage.local.get(['themePreference'], (result) => {
      if (result.themePreference !== undefined) {
        setIsDarkMode(result.themePreference === 'dark');
      }
    });

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      chrome.storage.local.get(['themePreference'], (result) => {
          if (result.themePreference === undefined) {
              setIsDarkMode(e.matches);
          }
      });
    };
    
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const toggleTheme = () => {
    const newTheme = !isDarkMode;
    setIsDarkMode(newTheme);
    // Save theme preference
    chrome.storage.local.set({ themePreference: newTheme ? 'dark' : 'light' });
  };

  const toggleFeature = (key: keyof Settings) => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    chrome.storage.local.set({ settings: next });
    setChanged(true);
  };

  const openPlanner = async () => {
    // Wait for the background to handle it before closing: if its service worker was asleep, closing the popup
    // right away can drop the message while the worker is still waking, and no planner opens.
    await chrome.runtime.sendMessage({ action: 'openPlanner' }).catch(() => undefined);
    window.close();
  };

  return (
    <div className={`App ${isDarkMode ? 'dark' : ''}`}>
      <header className="head">
        <img src={isDarkMode ? darkmodeLogo : icon128} className="logo" alt="" />
        <h1>Carleton Central<span>+</span></h1>
        <div className="theme" role="group" aria-label="Theme">
          <button type="button" aria-pressed={!isDarkMode} aria-label="Light theme" onClick={() => isDarkMode && toggleTheme()}>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="8" cy="8" r="3" /><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" /></svg>
          </button>
          <button type="button" aria-pressed={isDarkMode} aria-label="Dark theme" onClick={() => !isDarkMode && toggleTheme()}>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M13.5 9.6A5.5 5.5 0 0 1 6.4 2.5a5.5 5.5 0 1 0 7.1 7.1Z" /></svg>
          </button>
        </div>
      </header>

      <section className="block">
        <button className="primary" onClick={openPlanner}>Open schedule planner</button>
        <p className="hint">Build conflict-free timetables from the courses you want, ranked by your preferences.</p>
      </section>

      <section className="block" aria-labelledby="features-h">
        <h2 id="features-h">On Carleton Central</h2>
        <ul className="features">
          {FEATURES.map(([key, label]) => (
            <li key={key}>
              <label className="feature">
                <span>{label}</span>
                <input type="checkbox" checked={settings[key]} onChange={() => toggleFeature(key)} />
              </label>
            </li>
          ))}
        </ul>
        {changed && <p className="applies" role="status">Reload the Carleton Central page to apply.</p>}
      </section>

      <footer className="foot">
        <span>Ratings from <a href="https://www.ratemyprofessors.com" target="_blank" rel="noopener noreferrer">RateMyProfessors</a></span>
        <span>Nothing here registers or drops courses for you.</span>
      </footer>
    </div>
  )
}

export default App
