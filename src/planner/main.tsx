import React from 'react';
import ReactDOM from 'react-dom/client';
import { Planner } from './Planner';
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './planner.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <Planner />
    </React.StrictMode>,
);
