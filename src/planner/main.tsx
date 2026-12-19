import React from 'react';
import ReactDOM from 'react-dom/client';
import { Planner } from './Planner';
import './planner.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <Planner />
    </React.StrictMode>,
);
