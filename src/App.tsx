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

const CENTRAL_PAGES = ['bwysched.', 'bwskfshd.', 'pkg_exam_class_list.']

function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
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

    reloadCentralTab();
  };

  // Only reload tabs that match one of our content script URL patterns
  const reloadCentralTab = () => {
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
      const currentTab = tabs[0];
      if (currentTab?.url?.includes('central.carleton.ca/prod/') && CENTRAL_PAGES.some((p) => currentTab.url!.includes(p))) {
        chrome.tabs.reload(currentTab.id!);
      }
    });
  };

  const toggleFeature = (key: keyof Settings) => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    chrome.storage.local.set({ settings: next });
    reloadCentralTab();
  };

  const openPlanner = () => {
    chrome.runtime.sendMessage({ action: 'openPlanner' });
    window.close();
  };

  return (
    <div className={`App ${isDarkMode ? 'dark' : 'light'}`}>
      <header className="App-header">
        <h1>Carleton Central+</h1>
        <img src={isDarkMode ? darkmodeLogo : icon128} className="App-logo" alt="Carleton Central+ logo" />
        
        <div className="toggle-container">
          <label className="toggle-switch">
            <input 
              type="checkbox" 
              checked={isDarkMode} 
              onChange={toggleTheme}
            />
            <span className="slider">
              <span className="icon sun-icon">☀️</span>
              <span className="icon moon-icon">🌙</span>
            </span>
          </label>
        </div>

        <button className="planner-button" onClick={openPlanner}>Open Schedule Planner</button>

        <div className="features">
          {FEATURES.map(([key, label]) => (
            <label key={key} className="feature">
              <input type="checkbox" checked={settings[key]} onChange={() => toggleFeature(key)} />
              {label}
            </label>
          ))}
        </div>

        <div className="info-section">
          <p>
            Ratings, planning, calendar export and search tools for Carleton Central.
          </p>
          <p>
            <a
              className="App-link"
              href="https://www.ratemyprofessors.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              Visit RateMyProfessors
            </a>
          </p>
        </div>
      </header>
    </div>
  )
}

export default App
