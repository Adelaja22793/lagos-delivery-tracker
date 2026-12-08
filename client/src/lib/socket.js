// One Socket.IO connection for the whole app, plus hooks to use it.
import { useEffect, useState, useRef } from 'react';
import { io } from 'socket.io-client';

import { DEMO } from './api.js';
import { demoSocket } from '../demo/backend.js';

// The demo build swaps in a stand-in that works without a server.
export const socket = DEMO ? demoSocket : io({ autoConnect: true });

/**
 * Join a room (e.g. "track:LAG-DEMO42") while the component is mounted and
 * call handlers for events. Re-joins automatically after a reconnect.
 */
export function useRoom(room, handlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!room) return undefined;
    const join = () => socket.emit('join', room);
    join();
    socket.on('connect', join);

    const names = Object.keys(handlersRef.current);
    const listeners = names.map((name) => {
      const fn = (payload) => handlersRef.current[name]?.(payload);
      socket.on(name, fn);
      return [name, fn];
    });
    return () => {
      socket.emit('leave', room);
      socket.off('connect', join);
      listeners.forEach(([name, fn]) => socket.off(name, fn));
    };
  }, [room]);
}

export function useConnectionStatus() {
  const [connected, setConnected] = useState(socket.connected);
  useEffect(() => {
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    socket.on('connect', on);
    socket.on('disconnect', off);
    setConnected(socket.connected); // in case it connected before we subscribed
    return () => {
      socket.off('connect', on);
      socket.off('disconnect', off);
    };
  }, []);
  return connected;
}
