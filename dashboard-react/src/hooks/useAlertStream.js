import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Custom hook for WebSocket connection to real-time alert stream
 * @param {string} url - WebSocket URL (defaults to the current site)
 * @param {Object} options - Configuration options
 * @returns {Object} - { alerts, isConnected, error, reconnect }
 */
const defaultSocketUrl = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/alerts`;

const useAlertStream = (url = defaultSocketUrl, options = {}) => {
  const {
    autoReconnect = true,
    reconnectInterval = 3000,
    maxReconnectAttempts = 5,
    onMessage = null,
    onConnect = null,
    onDisconnect = null,
    onError = null,
  } = options;

  const [alerts, setAlerts] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState(null);
  const [reconnectCount, setReconnectCount] = useState(0);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const shouldReconnectRef = useRef(true);

  const connect = useCallback(() => {
    try {
      console.log('[WebSocket] Connecting to', url);
      const token = localStorage.getItem('access_token');
      const ws = new WebSocket(url, ['idps', token || '']);

      ws.onopen = () => {
        console.log('[WebSocket] Connected');
        setIsConnected(true);
        setError(null);
        setReconnectCount(0);
        
        if (onConnect) {
          onConnect();
        }
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          const data = message.data || message;
          console.log('[WebSocket] Message received:', data);

          // Add new alert to the beginning of the array
          setAlerts((prevAlerts) => [data, ...prevAlerts].slice(0, 100)); // Keep last 100

          if (onMessage) {
            onMessage(data);
          }
        } catch (err) {
          console.error('[WebSocket] Failed to parse message:', err);
        }
      };

      ws.onerror = (event) => {
        console.error('[WebSocket] Error:', event);
        const errorMsg = 'WebSocket connection error';
        setError(errorMsg);
        
        if (onError) {
          onError(errorMsg);
        }
      };

      ws.onclose = (event) => {
        console.log('[WebSocket] Disconnected. Code:', event.code, 'Reason:', event.reason);
        setIsConnected(false);
        
        if (onDisconnect) {
          onDisconnect(event);
        }

        // Auto-reconnect logic
        if (shouldReconnectRef.current && autoReconnect) {
          if (reconnectCount < maxReconnectAttempts) {
            console.log(
              `[WebSocket] Reconnecting in ${reconnectInterval}ms... (Attempt ${reconnectCount + 1}/${maxReconnectAttempts})`
            );
            reconnectTimeoutRef.current = setTimeout(() => {
              setReconnectCount((prev) => prev + 1);
              connect();
            }, reconnectInterval);
          } else {
            console.error('[WebSocket] Max reconnection attempts reached');
            setError('Failed to connect after multiple attempts');
          }
        }
      };

      wsRef.current = ws;
    } catch (err) {
      console.error('[WebSocket] Connection failed:', err);
      setError(err.message);
    }
  }, [url, autoReconnect, reconnectInterval, maxReconnectAttempts, reconnectCount, onMessage, onConnect, onDisconnect, onError]);

  const disconnect = useCallback(() => {
    shouldReconnectRef.current = false;
    
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    if (wsRef.current) {
      console.log('[WebSocket] Disconnecting...');
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const reconnect = useCallback(() => {
    console.log('[WebSocket] Manual reconnect triggered');
    disconnect();
    shouldReconnectRef.current = true;
    setReconnectCount(0);
    setTimeout(connect, 100);
  }, [connect, disconnect]);

  const sendMessage = useCallback((message) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
      console.log('[WebSocket] Message sent:', message);
      return true;
    } else {
      console.warn('[WebSocket] Cannot send message - not connected');
      return false;
    }
  }, []);

  const clearAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  // Connect on mount
  useEffect(() => {
    connect();

    // Cleanup on unmount
    return () => {
      shouldReconnectRef.current = false;
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  return {
    alerts,
    isConnected,
    error,
    reconnect,
    disconnect,
    sendMessage,
    clearAlerts,
    reconnectCount,
  };
};

export default useAlertStream;
