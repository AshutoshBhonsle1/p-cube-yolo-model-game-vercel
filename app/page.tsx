"use client";

import { useState, useEffect, useCallback } from "react";
import { initModel, runMachineInference } from "../lib/onnxHelper";

// 1. MASTER POOL: Put all 50 images here
const IMAGE_POOL = [
  { src: "/images/fire1.jpg", truth: 2 },
  { src: "/images/fire2.jpg", truth: 1 },
  { src: "/images/fire3.jpg", truth: 0 },
  { src: "/images/fire4.jpg", truth: 1 },
  { src: "/images/fire5.jpg", truth: 2 },
  { src: "/images/fire6.jpg", truth: 0 },
  // Add the rest of your 50 images following this exact format...
];

type LeaderboardEntry = { name: string; accuracy: number; time: number; points: number };

const calculatePoints = (accuracy: number, timeInSeconds: number) => {
  const accuracyScore = (accuracy / 6) * 5000;
  const timeSaved = Math.max(0, 15 - timeInSeconds);
  const speedScore = (timeSaved / 15) * 5000 * (accuracy / 6);
  return Math.round(accuracyScore + speedScore);
};

export default function GameController() {
  // Removed 'ai_calculating' state completely
  const [gameState, setGameState] = useState<'start' | 'pre_play' | 'playing' | 'results'>('start');
  const [playerName, setPlayerName] = useState("");
  
  // Active Round State
  const [roundImages, setRoundImages] = useState<string[]>([]);
  const [roundTruth, setRoundTruth] = useState<number[]>([]);

  // Human State
  const [humanGuesses, setHumanGuesses] = useState<number[]>([]);
  const [humanAccuracy, setHumanAccuracy] = useState(0);
  const [humanTime, setHumanTime] = useState(0);
  const [humanPoints, setHumanPoints] = useState(0);
  const [humanDone, setHumanDone] = useState(false);

  // AI State
  const [aiStats, setAiStats] = useState({ accuracy: 0, time: 0, points: 0 });
  const [aiStarted, setAiStarted] = useState(false);
  const [aiDone, setAiDone] = useState(false);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [resultsProcessed, setResultsProcessed] = useState(false);

  useEffect(() => {
    initModel();
    const saved = localStorage.getItem('fire_lb');
    if (saved) {
      setLeaderboard(JSON.parse(saved));
    } else {
      setLeaderboard([]);
    }
  }, []);

  // --- SILENT AI RUN (No Progress Bar) ---
  useEffect(() => {
    if (gameState === 'playing' && !aiStarted && roundImages.length > 0) {
      setAiStarted(true); // Lock it so it only fires once

      // Small 100ms delay to let the game board render first
      // FIXED: Removed the clearTimeout cleanup. Previously, React was cancelling 
      // this timeout instantly because setAiStarted triggered a re-render!
      setTimeout(() => {
        runMachineInference(roundImages).then((aiResults) => {
          let aAcc = 0;
          aiResults.counts.forEach((guess, index) => {
            if (guess === roundTruth[index]) aAcc++;
          });
          
          const aPoints = calculatePoints(aAcc, aiResults.timeInSeconds);
          setAiStats({ accuracy: aAcc, time: aiResults.timeInSeconds, points: aPoints });
          setAiDone(true);
        }).catch(err => {
          console.error("AI Failure:", err);
          setAiDone(true); // Failsafe unlock
        });
      }, 100);
    }
  }, [gameState, aiStarted, roundImages, roundTruth]);

  // Start Sequence: Shuffle and Prep
  const handleStartSequence = () => {
    if (!playerName) return;
    
    // Shuffle the master pool and pick 6
    const shuffled = [...IMAGE_POOL].sort(() => 0.5 - Math.random());
    const selected = shuffled.slice(0, 6);
    
    setRoundImages(selected.map(item => item.src));
    setRoundTruth(selected.map(item => item.truth));
    
    // Hard reset all flags for replayability
    setAiStarted(false);
    setAiDone(false);
    setHumanDone(false);
    setResultsProcessed(false);
    
    setGameState('pre_play');
  };

  const handleHumanComplete = (guesses: number[], accuracy: number, timeInSeconds: number) => {
    const hPoints = calculatePoints(accuracy, timeInSeconds);
    setHumanGuesses(guesses);
    setHumanAccuracy(accuracy);
    setHumanTime(timeInSeconds);
    setHumanPoints(hPoints);
    setHumanDone(true);

    // Removed the manual setGameState('ai_calculating')
    // Now it will just sit on the 'playing' screen for a millisecond until AI is done!
  };

  // Final Results Processor
  useEffect(() => {
    if (humanDone && aiDone && !resultsProcessed) {
      setResultsProcessed(true);
      
      setLeaderboard(prevLb => {
        let updatedLb = [...prevLb];
        const pName = playerName || "Anonymous";
        
        const existingHumanIdx = updatedLb.findIndex(entry => entry.name === pName);
        if (existingHumanIdx > -1) {
          if (humanPoints > updatedLb[existingHumanIdx].points) {
            updatedLb[existingHumanIdx] = { name: pName, accuracy: humanAccuracy, time: humanTime, points: humanPoints };
          }
        } else {
          updatedLb.push({ name: pName, accuracy: humanAccuracy, time: humanTime, points: humanPoints });
        }
        
        const existingMachineIdx = updatedLb.findIndex(entry => entry.name === 'Machine');
        if (existingMachineIdx > -1) {
           if (aiStats.points > updatedLb[existingMachineIdx].points) {
               updatedLb[existingMachineIdx] = { name: 'Machine', accuracy: aiStats.accuracy, time: aiStats.time, points: aiStats.points };
           }
        } else {
           updatedLb.push({ name: 'Machine', accuracy: aiStats.accuracy, time: aiStats.time, points: aiStats.points });
        }
        
        updatedLb.sort((a, b) => {
          if (b.points !== a.points) return b.points - a.points;
          return a.time - b.time;
        });
        
        const top10 = updatedLb.slice(0, 10);
        localStorage.setItem('fire_lb', JSON.stringify(top10));
        return top10;
      });
      
      setGameState('results');
    }
  }, [humanDone, aiDone, resultsProcessed, humanAccuracy, humanTime, humanPoints, aiStats, playerName]);

  /* --- SCREEN 1: START --- */
  if (gameState === 'start') {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center relative">
        <div className="z-10 text-center flex flex-col items-center mt-[-10vh]">
          <div className="flex items-center justify-center gap-4 mb-2">
            <span className="font-caveat text-[7rem] leading-none text-slate-800 transform -rotate-2">Human</span>
            <span className="text-2xl text-slate-400 font-sans mt-4">VS</span>
            <span className="font-stencil text-7xl text-slate-900 tracking-widest mt-4">MACHINE</span>
          </div>
          <h2 className="text-xl text-slate-500 mb-10 font-sans tracking-wide">Can you beat the machine?</h2>
          
          <input 
            type="text" 
            placeholder="Enter your name to begin" 
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleStartSequence()}
            className="w-80 px-8 py-4 rounded-full border border-slate-300 text-center text-slate-600 focus:outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-50 transition-all font-sans"
            autoComplete="off"
          />
        </div>

        <aside className="absolute right-12 top-1/2 transform -translate-y-1/2 bg-white p-6 rounded-2xl border border-slate-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)] w-80 z-20">
          <h3 className="text-center font-bold text-sm tracking-widest mb-4 text-slate-800">ALL-TIME HIGHS</h3>
          <ul className="space-y-2 font-sans text-sm">
            {leaderboard.map((entry, idx) => (
              <li key={idx} className={`flex justify-between items-center px-3 py-2 rounded-lg ${idx === 0 ? 'font-bold text-red-500 bg-red-50' : idx === 1 ? 'font-bold text-blue-600 bg-blue-50' : 'text-slate-600'}`}>
                <span className="truncate w-32">{idx + 1}. {entry.name}</span>
                <div className="flex flex-col items-end">
                  <span className={idx < 2 ? '' : 'font-bold text-slate-700'}>{entry.points} pts</span>
                  <span className="text-[10px] text-slate-400 font-normal leading-none">{entry.accuracy}/6 in {entry.time}s</span>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="absolute bottom-[10vh] left-1/4 flex gap-8 text-5xl">
          <span className="drop-shadow-md">🤖</span>
          <span className="drop-shadow-md">🏃</span>
          <span className="drop-shadow-md">🔥</span>
        </div>
      </main>
    );
  }

  /* --- SCREEN 2: COUNTDOWN --- */
  if (gameState === 'pre_play') {
    return <CountdownScreen name={playerName} onComplete={() => setGameState('playing')} />;
  }

  /* --- SCREEN 3: GAMEPLAY --- */
  if (gameState === 'playing') {
    return <GameplayScreen images={roundImages} truth={roundTruth} onComplete={handleHumanComplete} />;
  }

  /* --- SCREEN 4: RESULTS --- */
  if (gameState === 'results') {
    return (
      <ResultsScreen 
        name={playerName || "Anonymous"} 
        humanAccuracy={humanAccuracy} 
        humanTime={humanTime} 
        humanPoints={humanPoints}
        aiAccuracy={aiStats.accuracy} 
        aiTime={aiStats.time} 
        aiPoints={aiStats.points}
        leaderboard={leaderboard}
      />
    );
  }
}

/* =========================================
   Sub-Components
========================================= */

function CountdownScreen({ name, onComplete }: { name: string, onComplete: () => void }) {
  const [count, setCount] = useState(3);

  useEffect(() => {
    if (count === 0) {
      const whistle = new Audio('/sounds/whistle.mp3');
      whistle.play().catch(e => console.log("Audio requires user interaction first:", e));
    }
  }, [count]);

  useEffect(() => {
    if (count > 0) {
      const timer = setTimeout(() => setCount(count - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      const goTimer = setTimeout(() => onComplete(), 500); 
      return () => clearTimeout(goTimer);
    }
  }, [count, onComplete]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center relative bg-white bg-[linear-gradient(to_right,#cbd5e1_1px,transparent_1px),linear-gradient(to_bottom,#cbd5e1_1px,transparent_1px)] bg-[size:40px_40px] text-slate-800">
      <div className="z-10 text-center flex flex-col items-center mt-[-5vh]">
        <h2 className="text-xl text-slate-500 font-sans tracking-widest uppercase mb-4 bg-white/80 px-4 py-1 rounded-full">
          Prepare Yourself
        </h2>
        <h1 className="font-caveat text-[6rem] text-blue-600 leading-none mb-12 transform -rotate-2">
          {name || "Human"}
        </h1>
        <div className="flex items-center justify-center h-48 bg-white/50 w-full rounded-[3rem] backdrop-blur-sm p-12">
          {count > 0 ? (
            <span className="text-[12rem] font-stencil text-slate-800 leading-none drop-shadow-xl animate-pulse">
              {count}
            </span>
          ) : (
            <span className="text-[12rem] font-stencil text-red-500 leading-none drop-shadow-[0_0_40px_rgba(239,68,68,0.4)] animate-bounce">
              GO!
            </span>
          )}
        </div>
      </div>
      <div className="absolute bottom-[10vh] left-1/4 flex gap-8 text-5xl opacity-30">
        <span className="drop-shadow-md">⏱️</span>
        <span className="drop-shadow-md">🎯</span>
      </div>
    </div>
  );
}

function GameplayScreen({ images, truth, onComplete }: { images: string[], truth: number[], onComplete: (guesses: number[], accuracy: number, time: number) => void }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [localGuesses, setLocalGuesses] = useState<number[]>([]);
  const [startTime, setStartTime] = useState<number>(0);

  useEffect(() => {
    setStartTime(Date.now());
  }, []);

  const handleInput = useCallback((num: number) => {
    const newGuesses = [...localGuesses, num];
    setLocalGuesses(newGuesses);
    
    const btn = document.getElementById(`btn-${num}`);
    if (btn) {
      btn.classList.add('simulated-active');
      setTimeout(() => btn.classList.remove('simulated-active'), 100);
    }

    if (currentIndex + 1 < images.length) {
      setCurrentIndex(p => p + 1);
    } else {
      const endTime = Date.now();
      const timeInSeconds = Number(((endTime - startTime) / 1000).toFixed(1));
      
      let calculatedAccuracy = 0;
      newGuesses.forEach((guess, index) => {
        if (guess === truth[index]) calculatedAccuracy++;
      });

      onComplete(newGuesses, calculatedAccuracy, timeInSeconds);
    }
  }, [currentIndex, localGuesses, images.length, truth, onComplete, startTime]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') handleInput(parseInt(e.key));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleInput]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 relative">
      <div className="w-full max-w-5xl flex justify-between items-end mb-4">
        <h2 className="text-3xl text-slate-800 font-stencil tracking-widest">TARGET ACQUISITION</h2>
        <div className="text-sm font-bold text-slate-500 bg-white px-4 py-1.5 rounded-full border border-slate-200 font-sans tracking-widest">
          IMAGE <span className="text-blue-600 text-lg">{currentIndex + 1}</span>/6
        </div>
      </div>

      <div className="w-full max-w-5xl flex gap-8 h-[500px]">
        <div className="flex-1 bg-slate-900 border-[12px] border-slate-800 rounded-2xl relative shadow-lg overflow-hidden flex items-start p-4">
          <span className="text-slate-800 font-mono text-sm absolute top-4 left-4 z-10">Thermal view</span>
          <img src={images[currentIndex]} className="w-full h-full object-cover opacity-80 bg-slate-800" alt="Thermal" />
        </div>

        <div className="w-80 bg-slate-300 border-[6px] border-slate-600 shadow-[8px_8px_0px_#374151] rounded-2xl p-6 flex flex-col items-center justify-center">
          <p className="text-slate-600 mb-6 text-sm font-stencil tracking-widest">HUMAN COUNT?</p>
          <div className="grid grid-cols-3 gap-3 w-full">
            {[1,2,3,4,5,6,7,8,9].map(num => (
              <button key={num} id={`btn-${num}`} onClick={() => handleInput(num)} className="numpad-btn h-16 text-2xl font-stencil text-slate-800">
                {num}
              </button>
            ))}
            <div className="col-start-2">
              <button id="btn-0" onClick={() => handleInput(0)} className="numpad-btn w-full h-16 text-2xl font-stencil text-slate-800">0</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ResultsScreen({ name, humanAccuracy, humanTime, humanPoints, aiAccuracy, aiTime, aiPoints, leaderboard }: { name: string, humanAccuracy: number, humanTime: number, humanPoints: number, aiAccuracy: number, aiTime: number, aiPoints: number, leaderboard: LeaderboardEntry[] }) {
  const machineWins = aiPoints >= humanPoints;
  const displayName = name || "Anonymous";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8">
      
      <div className="text-center mb-8">
        <h1 className="font-stencil text-6xl text-slate-900 tracking-widest mb-3">
          {machineWins ? "MACHINE WINS!" : "HUMAN WINS!"}
        </h1>
        <p className="text-slate-500 font-sans">
          {machineWins ? "Better luck next time, human." : "Incredible! You beat the AI."}
        </p>
      </div>

      <div className="flex gap-8 w-full max-w-6xl items-start justify-center">
        
        <div className="flex-1 relative flex bg-white/50 backdrop-blur-sm p-12 rounded-[2rem] border border-dashed border-slate-300">
          <div className="absolute left-1/2 top-10 bottom-10 w-[1px] bg-slate-300 transform -translate-x-1/2"></div>
          <div className="absolute left-1/2 top-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-white border-2 border-slate-800 rounded-lg px-3 py-1 font-bold text-slate-800 text-sm z-10">VS</div>

          <div className="w-1/2 flex flex-col items-center pr-8">
            <h2 className="font-caveat text-5xl text-blue-600 mb-8 truncate w-full text-center">{displayName}</h2>
            
            <div className="bg-blue-600 text-white px-8 py-3 rounded-2xl mb-6 shadow-[0_4px_0px_#1e3a8a] transform -rotate-2">
              <span className="text-xs uppercase tracking-widest opacity-80 block text-center mb-1 font-sans">Current Run</span>
              <span className="font-stencil text-4xl">{humanPoints}</span>
            </div>
            
            <div className="flex gap-4 w-full justify-center">
              <div className="flex flex-col items-center">
                <span className="text-slate-400 text-[10px] tracking-widest uppercase">Accuracy</span>
                <span className="font-caveat text-3xl text-slate-800">{humanAccuracy}/6</span>
              </div>
              <div className="w-[1px] bg-slate-200"></div>
              <div className="flex flex-col items-center">
                <span className="text-slate-400 text-[10px] tracking-widest uppercase">Time</span>
                <span className="font-caveat text-3xl text-slate-800">{humanTime}s</span>
              </div>
            </div>
          </div>

          <div className="w-1/2 flex flex-col items-center pl-8">
            <h2 className="font-stencil text-4xl text-red-500 mb-8 tracking-wider mt-2">YOLOv8</h2>
            
            <div className="bg-red-500 text-white px-8 py-3 rounded-2xl mb-6 shadow-[0_4px_0px_#7f1d1d] transform rotate-1">
              <span className="text-xs uppercase tracking-widest opacity-80 block text-center mb-1 font-sans">Machine Run</span>
              <span className="font-stencil text-4xl">{aiPoints}</span>
            </div>

            <div className="flex gap-4 w-full justify-center">
              <div className="flex flex-col items-center">
                <span className="text-slate-400 text-[10px] tracking-widest uppercase">Accuracy</span>
                <span className="font-stencil text-2xl text-slate-800 mt-1">{aiAccuracy}/6</span>
              </div>
              <div className="w-[1px] bg-slate-200"></div>
              <div className="flex flex-col items-center">
                <span className="text-slate-400 text-[10px] tracking-widest uppercase">Time</span>
                <span className="font-stencil text-2xl text-slate-800 mt-1">{aiTime}s</span>
              </div>
            </div>
          </div>
        </div>

        <aside className="bg-white p-6 rounded-2xl border border-slate-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)] w-80 shrink-0">
          <h3 className="text-center font-bold text-sm tracking-widest mb-4 text-slate-800">ALL-TIME HIGHS</h3>
          <ul className="space-y-2 font-sans text-sm">
            {leaderboard.map((entry, idx) => {
              const isCurrentPlayer = entry.name === displayName;
              
              return (
                <li key={idx} className={`flex justify-between items-center px-3 py-2 rounded-lg ${isCurrentPlayer ? 'border-2 border-blue-400 bg-blue-50' : idx === 0 ? 'font-bold text-red-500 bg-red-50' : 'text-slate-600'}`}>
                  <span className="truncate w-32">{idx + 1}. {entry.name}</span>
                  <div className="flex flex-col items-end">
                    <span className={idx === 0 || isCurrentPlayer ? 'font-bold' : 'font-bold text-slate-700'}>{entry.points} pts</span>
                    <span className="text-[10px] text-slate-400 font-normal leading-none">{entry.accuracy}/6 in {entry.time}s</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

      </div>

      <div className="mt-12 relative flex flex-col items-center">
        <button onClick={() => window.location.reload()} className="play-btn px-10 py-4 font-stencil tracking-widest text-lg flex items-center gap-3 cursor-pointer">
          <span>&gt;</span> PLAY_AGAIN
        </button>
      </div>

    </div>
  );
}