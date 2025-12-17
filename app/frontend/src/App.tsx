import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { LandingPage, RealtimePage, SpeechSdkPage } from './pages';
import './App.css';

const App: React.FC = () => {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/realtime" element={<RealtimePage />} />
        <Route path="/speech-sdk" element={<SpeechSdkPage />} />
      </Routes>
    </Router>
  );
};

export default App;
