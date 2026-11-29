#!/usr/bin/env python3
"""
Detection Worker Service for Real-Time Intrusion Detection

This service monitors Zeek logs, performs ML-based threat detection,
and creates alerts in the database. Runs as a systemd service with
comprehensive monitoring, health checks, and graceful shutdown.

Requirements: FR-6 (Detection Worker Service)
"""

import os
import sys
import signal
import time
import json
import logging
import threading
import configparser
import asyncio
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, Any, Optional, List
from logging.handlers import RotatingFileHandler
from queue import Queue, Empty
from http.server import HTTPServer, BaseHTTPRequestHandler
from collections import deque

# Task 8: Alert creation dependencies
try:
    import aiohttp
    AIOHTTP_AVAILABLE = True
except ImportError:
    AIOHTTP_AVAILABLE = False
    logging.warning("aiohttp not available - install with: pip install aiohttp")

try:
    import redis
    REDIS_AVAILABLE = True
except ImportError:
    REDIS_AVAILABLE = False
    logging.warning("redis not available - install with: pip install redis")

# Task 9: Policy engine integration
try:
    from policy_engine import PolicyEngine, Alert as PolicyAlert, alert_from_dict
    POLICY_ENGINE_AVAILABLE = True
except ImportError:
    POLICY_ENGINE_AVAILABLE = False
    logging.warning("policy_engine not available")

# Prometheus metrics
from prometheus_client import Counter, Histogram, Gauge, start_http_server, REGISTRY


# Prometheus metrics definitions
METRICS = {
    # Counters
    'flows_processed_total': Counter(
        'idps_flows_processed_total',
        'Total number of network flows processed',
        ['proto', 'service']
    ),
    'alerts_created_total': Counter(
        'idps_alerts_created_total',
        'Total number of alerts created',
        ['severity', 'attack_type']
    ),
    'actions_executed_total': Counter(
        'idps_actions_executed_total',
        'Total number of prevention actions executed',
        ['action_type', 'status']
    ),
    'zeek_logs_processed_total': Counter(
        'idps_zeek_logs_processed_total',
        'Total number of Zeek log entries processed',
        ['log_type']
    ),
    'zeek_logs_errors_total': Counter(
        'idps_zeek_logs_errors_total',
        'Total number of Zeek log parsing errors',
        ['log_type', 'error_type']
    ),
    
    # Histograms
    'detections_latency_seconds': Histogram(
        'idps_detections_latency_seconds',
        'Detection latency from log entry to alert creation',
        buckets=[0.05, 0.1, 0.2, 0.5, 1.0, 2.0, 5.0]
    ),
    'model_inference_seconds': Histogram(
        'idps_model_inference_seconds',
        'Model inference time',
        ['model'],
        buckets=[0.01, 0.05, 0.1, 0.2, 0.5, 1.0]
    ),
    'feature_extraction_seconds': Histogram(
        'idps_feature_extraction_seconds',
        'Feature extraction time',
        buckets=[0.005, 0.01, 0.02, 0.05, 0.1, 0.2]
    ),
    
    # Gauges
    'blocked_ips_total': Gauge(
        'idps_blocked_ips_total',
        'Current number of blocked IPs'
    ),
    'isolated_hosts_total': Gauge(
        'idps_isolated_hosts_total',
        'Current number of isolated hosts'
    ),
    'worker_health': Gauge(
        'idps_worker_health',
        'Worker health status (1=healthy, 0=unhealthy)'
    ),
}


# Configuration defaults
DEFAULT_CONFIG = {
    'zeek': {
        'conn_log': '/usr/local/zeek/spool/zeek/conn.log',
        'http_log': '/usr/local/zeek/spool/zeek/http.log',
    },
    'models': {
        'base_path': '/home/ritesh/idps/ml',
    },
    'api': {
        'backend_url': 'http://localhost:8000',
        'auth_token': '',
    },
    'worker': {
        'max_flows_per_second': '1000',
        'batch_size': '10',
        'batch_timeout_seconds': '5',
        'metrics_port': '8001',
        'log_file': './logs/detection_worker.log',
        'log_max_bytes': '104857600',  # 100MB
        'log_backup_count': '10',
    },
    'redis': {
        'host': 'localhost',
        'port': '6379',
        'db': '0',
        'alerts_channel': 'alerts:new',
    },
    'alerts': {
        'deduplication_ttl_seconds': '60',
        'max_retries': '3',
        'retry_backoff_base': '1',  # Exponential backoff: 1s, 2s, 4s
    },
    'sentry': {
        'dsn': '',
        'enabled': 'false',
    }
}


class DetectionWorkerConfig:
    """Configuration manager with INI file and environment variable fallback"""
    
    def __init__(self, config_path: Optional[str] = None):
        self.config = configparser.ConfigParser()
        self.config.read_dict(DEFAULT_CONFIG)
        
        # Try to load from config file
        if config_path and Path(config_path).exists():
            self.config.read(config_path)
            logging.info(f"Loaded configuration from {config_path}")
        else:
            logging.info("Using default configuration with environment variable overrides")
        
        # Override with environment variables
        self._load_env_overrides()
    
    def _load_env_overrides(self):
        """Load configuration from environment variables"""
        env_mappings = {
            'ZEEK_CONN_LOG': ('zeek', 'conn_log'),
            'ZEEK_HTTP_LOG': ('zeek', 'http_log'),
            'MODELS_BASE_PATH': ('models', 'base_path'),
            'API_BACKEND_URL': ('api', 'backend_url'),
            'API_AUTH_TOKEN': ('api', 'auth_token'),
            'WORKER_MAX_FLOWS_PER_SECOND': ('worker', 'max_flows_per_second'),
            'WORKER_BATCH_SIZE': ('worker', 'batch_size'),
            'WORKER_LOG_FILE': ('worker', 'log_file'),
            'METRICS_PORT': ('worker', 'metrics_port'),
            'REDIS_HOST': ('redis', 'host'),
            'REDIS_PORT': ('redis', 'port'),
            'REDIS_DB': ('redis', 'db'),
            'ALERTS_DEDUPLICATION_TTL': ('alerts', 'deduplication_ttl_seconds'),
            'SENTRY_DSN': ('sentry', 'dsn'),
            'SENTRY_ENABLED': ('sentry', 'enabled'),
        }
        
        for env_var, (section, key) in env_mappings.items():
            value = os.getenv(env_var)
            if value:
                self.config.set(section, key, value)
                logging.debug(f"Override {section}.{key} from env var {env_var}")
    
    def get(self, section: str, key: str, fallback: Any = None) -> str:
        """Get configuration value"""
        return self.config.get(section, key, fallback=fallback)
    
    def getint(self, section: str, key: str, fallback: int = 0) -> int:
        """Get integer configuration value"""
        return self.config.getint(section, key, fallback=fallback)
    
    def to_dict(self) -> Dict[str, Dict[str, str]]:
        """Convert configuration to dictionary"""
        return {section: dict(self.config.items(section)) 
                for section in self.config.sections()}


class StructuredLogger:
    """Structured JSON logger with rotation"""
    
    def __init__(self, log_file: str, max_bytes: int, backup_count: int):
        # Ensure log directory exists
        log_path = Path(log_file)
        log_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Configure root logger
        self.logger = logging.getLogger('detection_worker')
        self.logger.setLevel(logging.DEBUG if os.getenv('LOG_LEVEL') == 'DEBUG' else logging.INFO)
        self.logger.propagate = False
        
        # Remove existing handlers
        self.logger.handlers.clear()
        
        # Add rotating file handler
        file_handler = RotatingFileHandler(
            log_file,
            maxBytes=max_bytes,
            backupCount=backup_count
        )
        file_handler.setFormatter(self._json_formatter())
        self.logger.addHandler(file_handler)
        
        # Add console handler for debugging
        console_handler = logging.StreamHandler(sys.stdout)
        console_handler.setFormatter(self._json_formatter())
        self.logger.addHandler(console_handler)
    
    def _json_formatter(self):
        """Create JSON formatter"""
        class JSONFormatter(logging.Formatter):
            def format(self, record):
                log_data = {
                    'timestamp': datetime.utcnow().isoformat() + 'Z',
                    'level': record.levelname,
                    'message': record.getMessage(),
                    'logger': record.name,
                }
                
                # Add exception info if present
                if record.exc_info:
                    log_data['exception'] = self.formatException(record.exc_info)
                
                # Add extra context if present
                if hasattr(record, 'context'):
                    log_data['context'] = record.context
                
                return json.dumps(log_data)
        
        return JSONFormatter()
    
    def log(self, level: str, message: str, context: Optional[Dict[str, Any]] = None):
        """Log with structured context"""
        extra = {'context': context} if context else {}
        getattr(self.logger, level.lower())(message, extra=extra)


class RateLimiter:
    """Token bucket rate limiter"""
    
    def __init__(self, max_rate: int):
        self.max_rate = max_rate
        self.tokens = max_rate
        self.last_update = time.time()
        self.lock = threading.Lock()
    
    def allow(self) -> bool:
        """Check if request is allowed under rate limit"""
        with self.lock:
            now = time.time()
            elapsed = now - self.last_update
            
            # Refill tokens based on elapsed time
            self.tokens = min(self.max_rate, self.tokens + elapsed * self.max_rate)
            self.last_update = now
            
            if self.tokens >= 1:
                self.tokens -= 1
                return True
            return False


class DetectionWorker:
    """Main detection worker service"""
    
    def __init__(self, config_path: Optional[str] = None):
        self.config = DetectionWorkerConfig(config_path)
        
        # Initialize logger
        log_file = self.config.get('worker', 'log_file')
        max_bytes = self.config.getint('worker', 'log_max_bytes')
        backup_count = self.config.getint('worker', 'log_backup_count')
        self.logger = StructuredLogger(log_file, max_bytes, backup_count)
        
        # Initialize Sentry if configured
        self._init_sentry()
        
        # Service state
        self.running = False
        self.shutdown_event = threading.Event()
        self.start_time = datetime.utcnow()
        
        # Statistics
        self.stats = {
            'flows_processed': 0,
            'alerts_created': 0,
            'last_detection_at': None,
            'models_loaded': False,
            'zeek_logs_accessible': False,
        }
        self.stats_lock = threading.Lock()
        
        # Rate limiting
        max_flows = self.config.getint('worker', 'max_flows_per_second', fallback=1000)
        self.rate_limiter = RateLimiter(max_flows)
        
        # Flow processing queue
        self.flow_queue = Queue(maxsize=10000)
        
        # Alert queue for policy evaluation (Task 9)
        self.alert_queue = Queue(maxsize=1000)
        
        # Policy engine (Task 9)
        self.policy_engine = None
        
        # Worker threads
        self.threads = []
        
        # Metrics server started flag
        self.metrics_server_started = False
    
    def _init_sentry(self):
        """Initialize Sentry error tracking if configured"""
        try:
            sentry_enabled = self.config.get('sentry', 'enabled', fallback='false').lower() == 'true'
            sentry_dsn = self.config.get('sentry', 'dsn', fallback='')
            
            if sentry_enabled and sentry_dsn:
                import sentry_sdk
                sentry_sdk.init(
                    dsn=sentry_dsn,
                    traces_sample_rate=0.1,
                    environment=os.getenv('ENVIRONMENT', 'production'),
                )
                self.logger.log('info', 'Sentry error tracking initialized')
            else:
                self.logger.log('info', 'Sentry error tracking disabled')
        except ImportError:
            self.logger.log('warning', 'Sentry SDK not installed, error tracking disabled')
        except Exception as e:
            self.logger.log('error', f'Failed to initialize Sentry: {e}')
    
    def log_startup_banner(self):
        """Log startup banner with configuration"""
        banner = """
╔══════════════════════════════════════════════════════════════╗
║         Detection Worker Service - Starting                  ║
╚══════════════════════════════════════════════════════════════╝
        """
        print(banner)
        
        config_dict = self.config.to_dict()
        # Mask sensitive values
        if 'api' in config_dict and 'auth_token' in config_dict['api']:
            if config_dict['api']['auth_token']:
                config_dict['api']['auth_token'] = '***MASKED***'
        
        self.logger.log('info', 'Detection Worker Service starting', context={
            'version': '1.0.0',
            'start_time': self.start_time.isoformat(),
            'config': config_dict,
            'python_version': sys.version.split()[0],
            'pid': os.getpid(),
        })
    
    def setup_signal_handlers(self):
        """Setup signal handlers for graceful shutdown"""
        def signal_handler(signum, frame):
            sig_name = signal.Signals(signum).name
            self.logger.log('info', f'Received signal {sig_name}, initiating graceful shutdown')
            self.shutdown()
        
        signal.signal(signal.SIGTERM, signal_handler)
        signal.signal(signal.SIGINT, signal_handler)
    
    def start_metrics_server(self):
        """Start Prometheus metrics HTTP server"""
        if self.metrics_server_started:
            return
        
        port = self.config.getint('worker', 'metrics_port', fallback=8001)
        
        try:
            start_http_server(port)
            self.metrics_server_started = True
            self.logger.log('info', f'Prometheus metrics server started', context={'port': port, 'endpoint': f'http://localhost:{port}/metrics'})
        except Exception as e:
            self.logger.log('error', f'Failed to start metrics server: {e}')
            # Try to capture with Sentry if available
            try:
                import sentry_sdk
                sentry_sdk.capture_exception(e)
            except:
                pass
    
    def get_health_status(self) -> Dict[str, Any]:
        """Get current health status"""
        with self.stats_lock:
            uptime_seconds = (datetime.utcnow() - self.start_time).total_seconds()
            
            # Determine status
            status = 'unhealthy'
            if self.stats['models_loaded'] and self.stats['zeek_logs_accessible']:
                last_detection = self.stats['last_detection_at']
                if last_detection is None:
                    # Just started, give it some time
                    status = 'healthy' if uptime_seconds < 60 else 'degraded'
                else:
                    time_since_last = (datetime.utcnow() - last_detection).total_seconds()
                    if time_since_last < 300:  # 5 minutes
                        status = 'healthy'
                    elif time_since_last < 600:  # 10 minutes
                        status = 'degraded'
            
            return {
                'status': status,
                'models_loaded': self.stats['models_loaded'],
                'zeek_logs_accessible': self.stats['zeek_logs_accessible'],
                'last_detection_at': self.stats['last_detection_at'].isoformat() + 'Z' if self.stats['last_detection_at'] else None,
                'flows_processed_total': self.stats['flows_processed'],
                'alerts_created_total': self.stats['alerts_created'],
                'uptime_seconds': int(uptime_seconds),
            }
    
    def check_zeek_logs(self) -> bool:
        """Check if Zeek logs are accessible"""
        conn_log = Path(self.config.get('zeek', 'conn_log'))
        http_log = Path(self.config.get('zeek', 'http_log'))
        
        accessible = conn_log.exists() and http_log.exists()
        
        with self.stats_lock:
            self.stats['zeek_logs_accessible'] = accessible
        
        if not accessible:
            self.logger.log('warning', 'Zeek logs not accessible', context={
                'conn_log': str(conn_log),
                'http_log': str(http_log),
                'conn_exists': conn_log.exists(),
                'http_exists': http_log.exists(),
            })
        
        return accessible
    
    def worker_thread_conn_monitor(self):
        """Worker thread: Monitor conn.log"""
        self.logger.log('info', 'Connection log monitor thread started')
        
        while not self.shutdown_event.is_set():
            try:
                # TODO: Implement tail-following logic (Task 6)
                time.sleep(0.1)
            except Exception as e:
                self.logger.log('error', f'Connection monitor error: {e}', context={
                    'exception': str(e)
                })
                time.sleep(1)
        
        self.logger.log('info', 'Connection log monitor thread stopped')
    
    def worker_thread_http_monitor(self):
        """Worker thread: Monitor http.log"""
        self.logger.log('info', 'HTTP log monitor thread started')
        
        while not self.shutdown_event.is_set():
            try:
                # TODO: Implement tail-following logic (Task 6)
                time.sleep(0.1)
            except Exception as e:
                self.logger.log('error', f'HTTP monitor error: {e}', context={
                    'exception': str(e)
                })
                time.sleep(1)
        
        self.logger.log('info', 'HTTP log monitor thread stopped')
    
    def worker_thread_detection(self):
        """Worker thread: Process flows and perform detection"""
        self.logger.log('info', 'Detection processor thread started')
        
        while not self.shutdown_event.is_set():
            try:
                # Get flow from queue with timeout
                try:
                    flow = self.flow_queue.get(timeout=1)
                except Empty:
                    continue
                
                # Check rate limit
                if not self.rate_limiter.allow():
                    self.logger.log('warning', 'Rate limit exceeded, dropping flow')
                    continue
                
                # TODO: Implement feature extraction and ML inference (Task 7)
                # TODO: Implement alert creation (Task 8)
                
                with self.stats_lock:
                    self.stats['flows_processed'] += 1
                    self.stats['last_detection_at'] = datetime.utcnow()
                
            except Exception as e:
                self.logger.log('error', f'Detection processor error: {e}', context={
                    'exception': str(e)
                })
                time.sleep(0.1)
        
        self.logger.log('info', 'Detection processor thread stopped')
    
    def worker_thread_metrics(self):
        """Worker thread: Publish metrics to Prometheus"""
        self.logger.log('info', 'Metrics publisher thread started')
        
        while not self.shutdown_event.is_set():
            try:
                # Update gauge metrics from database
                self._update_gauge_metrics()
                
                # Update worker health metric
                health_status = self.get_health_status()
                METRICS['worker_health'].set(1 if health_status['status'] == 'healthy' else 0)
                
                # Sleep for 15 seconds
                for _ in range(15):
                    if self.shutdown_event.is_set():
                        break
                    time.sleep(1)
                    
            except Exception as e:
                self.logger.log('error', f'Metrics publisher error: {e}', context={
                    'exception': str(e)
                })
                # Capture with Sentry if available
                try:
                    import sentry_sdk
                    sentry_sdk.capture_exception(e)
                except:
                    pass
                time.sleep(15)
        
        self.logger.log('info', 'Metrics publisher thread stopped')
    
    def _update_gauge_metrics(self):
        """Update gauge metrics by querying the database"""
        try:
            import requests
            
            backend_url = self.config.get('api', 'backend_url')
            auth_token = self.config.get('api', 'auth_token')
            
            headers = {}
            if auth_token:
                headers['Authorization'] = f'Bearer {auth_token}'
            
            # Query blocked IPs count
            try:
                response = requests.get(
                    f'{backend_url}/api/v1/actions/blocked-ips',
                    headers=headers,
                    timeout=5
                )
                if response.status_code == 200:
                    blocked_ips = response.json()
                    METRICS['blocked_ips_total'].set(len(blocked_ips) if isinstance(blocked_ips, list) else 0)
            except Exception as e:
                self.logger.log('debug', f'Failed to query blocked IPs: {e}')
            
            # Query isolated hosts count
            try:
                response = requests.get(
                    f'{backend_url}/api/v1/actions/isolated-hosts',
                    headers=headers,
                    timeout=5
                )
                if response.status_code == 200:
                    isolated_hosts = response.json()
                    METRICS['isolated_hosts_total'].set(len(isolated_hosts) if isinstance(isolated_hosts, list) else 0)
            except Exception as e:
                self.logger.log('debug', f'Failed to query isolated hosts: {e}')
                
        except ImportError:
            self.logger.log('debug', 'requests library not available for gauge metrics')
        except Exception as e:
            self.logger.log('debug', f'Error updating gauge metrics: {e}')
    
    def start(self):
        """Start the detection worker service"""
        self.running = True
        
        # Log startup banner
        self.log_startup_banner()
        
        # Setup signal handlers
        self.setup_signal_handlers()
        
        # Check Zeek logs
        self.check_zeek_logs()
        
        # Start Prometheus metrics server
        self.start_metrics_server()
        
        # TODO: Load ML models (Task 5)
        # For now, mark as loaded (placeholder)
        with self.stats_lock:
            self.stats['models_loaded'] = True
        
        # Start worker threads
        threads_config = [
            ('ConnMonitor', self.worker_thread_conn_monitor),
            ('HTTPMonitor', self.worker_thread_http_monitor),
            ('Detection', self.worker_thread_detection),
            ('Metrics', self.worker_thread_metrics),
        ]
        
        for name, target in threads_config:
            thread = threading.Thread(target=target, daemon=False, name=name)
            thread.start()
            self.threads.append(thread)
        
        self.logger.log('info', 'All worker threads started', context={
            'thread_count': len(self.threads),
            'thread_names': [t.name for t in self.threads]
        })
        
        # Main loop
        try:
            while self.running:
                time.sleep(1)
        except KeyboardInterrupt:
            self.logger.log('info', 'Keyboard interrupt received')
            self.shutdown()
    
    def shutdown(self):
        """Gracefully shutdown the service"""
        if not self.running:
            return
        
        self.logger.log('info', 'Initiating graceful shutdown')
        self.running = False
        self.shutdown_event.set()
        
        # Wait for worker threads to finish (max 30 seconds)
        shutdown_timeout = 30
        start_time = time.time()
        
        for thread in self.threads:
            remaining_time = shutdown_timeout - (time.time() - start_time)
            if remaining_time > 0 and thread.is_alive() and not thread.daemon:
                self.logger.log('info', f'Waiting for thread {thread.name} to finish')
                thread.join(timeout=remaining_time)
        
        # Log final statistics
        with self.stats_lock:
            self.logger.log('info', 'Detection worker stopped', context={
                'uptime_seconds': int((datetime.utcnow() - self.start_time).total_seconds()),
                'flows_processed': self.stats['flows_processed'],
                'alerts_created': self.stats['alerts_created'],
            })
        
        print("\n╔══════════════════════════════════════════════════════════════╗")
        print("║         Detection Worker Service - Stopped                  ║")
        print("╚══════════════════════════════════════════════════════════════╝\n")


def main():
    """Fail closed: this unfinished host worker is not part of the runnable profile."""
    raise SystemExit(
        "The legacy detection worker is incomplete and disabled. Start the offline demo with `docker compose up`."
    )


if __name__ == '__main__':
    main()
