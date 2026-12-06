import React from 'react';
import { createRoot } from 'react-dom/client';
import { FloatingApp } from '../../src/components/FloatingApp';
import '../../src/styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode><FloatingApp /></React.StrictMode>,
);