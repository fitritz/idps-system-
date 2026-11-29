"""Policy Engine for Automated Response Actions

This module implements a policy engine that evaluates alerts and automatically
triggers response actions (e.g., IP blocking, host isolation) based on 
configurable rules. It supports:

- Default hardcoded policies (always enabled)
- Database-backed custom policies with priority ordering
- Repeat offender tracking via Redis
- Dry-run mode for testing policies
- Policy hot-reload (reload every 60s)
- Comprehensive audit logging

Usage:
    from policy_engine import PolicyEngine
    
    engine = PolicyEngine(
        backend_url="http://localhost:8000",
        auth_token="JWT_token",
        redis_url="redis://localhost:6379",
        dry_run=False
    )
    
    # Evaluate an alert and trigger actions
    await engine.evaluate_alert(alert_data)
"""

import asyncio
import json
import logging
import os
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from uuid import UUID, uuid4

import aiohttp
import redis.asyncio as aioredis


@dataclass
class Alert:
    """Alert data structure for policy evaluation"""
    alert_id: str
    flow_id: str
    src_ip: str
    dst_ip: str
    src_port: int
    dst_port: int
    protocol: int
    attack_type: str
    severity: str
    confidence: float
    model_name: str
    created_at: datetime


@dataclass
class Policy:
    """Policy rule structure"""
    policy_id: str
    name: str
    enabled: bool
    priority: int
    conditions: Dict[str, Any]
    actions: List[Dict[str, Any]]


class PolicyEngine:
    """
    Policy engine that evaluates alerts and triggers automated response actions.
    
    Features:
    - Default hardcoded policies (Critical auto-block, DDoS auto-block, etc.)
    - Database-backed custom policies loaded dynamically
    - Repeat offender tracking using Redis
    - Policy evaluation in priority order (lower number = higher priority)
    - Dry-run mode for testing (logs actions without executing)
    - Policy hot-reload (reloads policies from DB every 60 seconds)
    - Comprehensive audit logging for all triggered actions
    
    Attributes:
        backend_url: Backend API base URL (e.g., http://localhost:8000)
        auth_token: JWT authentication token for API calls
        redis_url: Redis connection URL for repeat offender tracking
        dry_run: If True, log actions without executing them
        logger: Python logger instance
    """
    
    # Default policies (hardcoded, always enabled)
    DEFAULT_POLICIES = [
        {
            "policy_id": "default_critical_autoblock",
            "name": "Critical Alert Auto-Block",
            "enabled": True,
            "priority": 1,
            "conditions": {
                "severity": "critical",
                "confidence_min": 0.95
            },
            "actions": [
                {"type": "block_ip", "duration": "permanent"}
            ]
        },
        {
            "policy_id": "default_ddos_autoblock",
            "name": "DDoS Auto-Block",
            "enabled": True,
            "priority": 2,
            "conditions": {
                "attack_type": "DDoS",
                "confidence_min": 0.90
            },
            "actions": [
                {"type": "block_ip", "duration": "permanent"}
            ]
        },
        {
            "policy_id": "default_sqli_autoblock",
            "name": "SQL Injection Auto-Block",
            "enabled": True,
            "priority": 3,
            "conditions": {
                "attack_type": "SQL Injection",
                "confidence_min": 0.90
            },
            "actions": [
                {"type": "block_ip", "duration": "permanent"}
            ]
        },
        {
            "policy_id": "default_bruteforce_threshold",
            "name": "Brute Force Repeat Offender Block",
            "enabled": True,
            "priority": 4,
            "conditions": {
                "attack_type": "Brute Force",
                "repeat_threshold": 5,
                "repeat_window_minutes": 10
            },
            "actions": [
                {"type": "block_ip", "duration": "1h"}
            ]
        },
        {
            "policy_id": "default_portscan_log",
            "name": "PortScan Log Only",
            "enabled": True,
            "priority": 10,
            "conditions": {
                "attack_type": "PortScan",
                "confidence_min": 0.80
            },
            "actions": [
                {"type": "log_only"}
            ]
        }
    ]
    
    def __init__(
        self,
        backend_url: str,
        auth_token: Optional[str] = None,
        redis_url: str = "redis://localhost:6379",
        dry_run: bool = False,
        logger: Optional[logging.Logger] = None
    ):
        """
        Initialize the PolicyEngine.
        
        Args:
            backend_url: Backend API base URL (e.g., http://localhost:8000)
            auth_token: JWT authentication token for API calls
            redis_url: Redis connection URL for repeat offender tracking
            dry_run: If True, log actions without executing them
            logger: Python logger instance (creates new one if None)
        """
        self.backend_url = backend_url.rstrip('/')
        self.auth_token = auth_token
        self.redis_url = redis_url
        self.dry_run = dry_run or os.getenv('POLICY_DRY_RUN', 'false').lower() == 'true'
        self.logger = logger or logging.getLogger(__name__)
        
        # Policy storage
        self.policies: List[Policy] = []
        self.last_policy_reload = 0.0
        self.policy_reload_interval = 60.0  # seconds
        
        # Redis connection for repeat offender tracking
        self.redis_client: Optional[aioredis.Redis] = None
        
        # HTTP session for API calls
        self.http_session: Optional[aiohttp.ClientSession] = None
        
        # Statistics
        self.stats = {
            'alerts_evaluated': 0,
            'actions_triggered': 0,
            'policies_matched': 0,
            'errors': 0
        }
        
        self.logger.info(f"PolicyEngine initialized (dry_run={self.dry_run})")
    
    async def initialize(self):
        """
        Initialize async resources (Redis, HTTP session).
        Must be called before using the engine.
        """
        try:
            # Initialize Redis connection
            self.redis_client = await aioredis.from_url(
                self.redis_url,
                encoding="utf-8",
                decode_responses=True
            )
            await self.redis_client.ping()
            self.logger.info("Redis connection established")
        except Exception as e:
            self.logger.error(f"Failed to connect to Redis: {e}")
            self.redis_client = None
        
        # Initialize HTTP session
        headers = {}
        if self.auth_token:
            headers['Authorization'] = f"Bearer {self.auth_token}"
        
        self.http_session = aiohttp.ClientSession(headers=headers)
        self.logger.info("HTTP session initialized")
        
        # Load policies for the first time
        await self.reload_policies()
    
    async def close(self):
        """Close async resources (Redis, HTTP session)"""
        if self.redis_client:
            await self.redis_client.close()
            self.logger.info("Redis connection closed")
        
        if self.http_session:
            await self.http_session.close()
            self.logger.info("HTTP session closed")
    
    async def reload_policies(self):
        """
        Reload policies from database.
        Combines default policies with custom database-backed policies.
        Sorts by priority (lower number = higher priority).
        """
        try:
            # Start with default policies
            policies = []
            for policy_dict in self.DEFAULT_POLICIES:
                policies.append(Policy(
                    policy_id=policy_dict['policy_id'],
                    name=policy_dict['name'],
                    enabled=policy_dict['enabled'],
                    priority=policy_dict['priority'],
                    conditions=policy_dict['conditions'],
                    actions=policy_dict['actions']
                ))
            
            # Load custom policies from database via API
            try:
                if self.http_session:
                    # Note: In production, this would call GET /api/v1/policies
                    # For now, we'll just use defaults
                    # TODO: Implement policy CRUD API endpoints (future task)
                    pass
            except Exception as e:
                self.logger.warning(f"Failed to load policies from database: {e}")
            
            # Sort by priority (ascending - lower number first)
            policies.sort(key=lambda p: p.priority)
            
            self.policies = policies
            self.last_policy_reload = time.time()
            
            self.logger.info(f"Loaded {len(policies)} policies (default + custom)")
            
        except Exception as e:
            self.logger.error(f"Failed to reload policies: {e}")
            self.stats['errors'] += 1
    
    async def check_and_reload_policies(self):
        """Check if policies need reloading (every 60 seconds)"""
        if time.time() - self.last_policy_reload > self.policy_reload_interval:
            await self.reload_policies()
    
    async def evaluate_alert(self, alert: Alert) -> bool:
        """
        Evaluate an alert against all policies and trigger matching actions.
        
        Policies are evaluated in priority order (lower number first).
        Stops at the first matching policy.
        
        Args:
            alert: Alert object to evaluate
            
        Returns:
            True if a policy matched and action was triggered, False otherwise
        """
        self.stats['alerts_evaluated'] += 1
        
        # Check if we need to reload policies
        await self.check_and_reload_policies()
        
        # Evaluate policies in priority order
        for policy in self.policies:
            if not policy.enabled:
                continue
            
            if await self._matches_policy(alert, policy):
                self.logger.info(
                    f"Alert {alert.alert_id} matched policy '{policy.name}' (priority={policy.priority})",
                    extra={
                        'alert_id': alert.alert_id,
                        'policy_id': policy.policy_id,
                        'policy_name': policy.name,
                        'src_ip': alert.src_ip,
                        'attack_type': alert.attack_type,
                        'severity': alert.severity,
                        'confidence': alert.confidence
                    }
                )
                
                # Trigger actions
                await self._execute_actions(alert, policy)
                
                self.stats['policies_matched'] += 1
                return True
        
        # No policy matched - default action is "create alert only"
        self.logger.debug(
            f"Alert {alert.alert_id} did not match any policy",
            extra={'alert_id': alert.alert_id, 'src_ip': alert.src_ip}
        )
        return False
    
    async def _matches_policy(self, alert: Alert, policy: Policy) -> bool:
        """
        Check if an alert matches a policy's conditions.
        
        Args:
            alert: Alert to check
            policy: Policy to match against
            
        Returns:
            True if alert matches all policy conditions, False otherwise
        """
        conditions = policy.conditions
        
        # Check severity
        if 'severity' in conditions:
            if alert.severity != conditions['severity']:
                return False
        
        # Check attack_type
        if 'attack_type' in conditions:
            if alert.attack_type != conditions['attack_type']:
                return False
        
        # Check confidence threshold
        if 'confidence_min' in conditions:
            if alert.confidence < conditions['confidence_min']:
                return False
        
        # Check repeat offender threshold
        if 'repeat_threshold' in conditions:
            repeat_count = await self._get_repeat_count(
                alert.src_ip,
                conditions.get('repeat_window_minutes', 10)
            )
            
            if repeat_count < conditions['repeat_threshold']:
                return False
        
        # All conditions matched
        return True
    
    async def _get_repeat_count(self, src_ip: str, window_minutes: int) -> int:
        """
        Get the number of alerts from a source IP in the given time window.
        Uses Redis for tracking.
        
        Args:
            src_ip: Source IP address
            window_minutes: Time window in minutes
            
        Returns:
            Number of alerts from this IP in the time window
        """
        if not self.redis_client:
            self.logger.warning("Redis not available, cannot track repeat offenders")
            return 0
        
        try:
            key = f"alerts:{src_ip}"
            
            # Increment counter
            await self.redis_client.incr(key)
            
            # Set expiry on first alert (TTL = window)
            ttl = await self.redis_client.ttl(key)
            if ttl == -1:  # No expiry set
                await self.redis_client.expire(key, window_minutes * 60)
            
            # Get current count
            count = await self.redis_client.get(key)
            return int(count) if count else 0
            
        except Exception as e:
            self.logger.error(f"Failed to track repeat offender: {e}")
            return 0
    
    async def _execute_actions(self, alert: Alert, policy: Policy):
        """
        Execute all actions defined in a policy.
        
        Args:
            alert: Alert that triggered the policy
            policy: Policy containing actions to execute
        """
        for action in policy.actions:
            try:
                action_type = action.get('type')
                
                if action_type == 'block_ip':
                    await self._action_block_ip(alert, action, policy)
                elif action_type == 'isolate_host':
                    await self._action_isolate_host(alert, action, policy)
                elif action_type == 'log_only':
                    await self._action_log_only(alert, policy)
                else:
                    self.logger.warning(f"Unknown action type: {action_type}")
                
                self.stats['actions_triggered'] += 1
                
            except Exception as e:
                self.logger.error(
                    f"Failed to execute action {action.get('type')}: {e}",
                    extra={
                        'alert_id': alert.alert_id,
                        'policy_id': policy.policy_id,
                        'action': action
                    }
                )
                self.stats['errors'] += 1
    
    async def _action_block_ip(
        self,
        alert: Alert,
        action: Dict[str, Any],
        policy: Policy
    ):
        """
        Execute block_ip action via backend API.
        
        Args:
            alert: Alert that triggered the action
            action: Action configuration (contains duration)
            policy: Policy that triggered the action
        """
        duration = action.get('duration', 'permanent')
        
        payload = {
            'ip_address': alert.src_ip,
            'reason': f"Auto-blocked by policy '{policy.name}' - {alert.attack_type} detected (confidence={alert.confidence:.4f})"
        }
        
        # Add duration if not permanent
        if duration != 'permanent':
            payload['duration'] = duration
        
        if self.dry_run:
            self.logger.info(
                f"[DRY-RUN] Would block IP {alert.src_ip} (duration={duration})",
                extra={
                    'alert_id': alert.alert_id,
                    'policy_id': policy.policy_id,
                    'payload': payload
                }
            )
            return
        
        try:
            # Call backend API
            url = f"{self.backend_url}/api/v1/actions/block-ip"
            async with self.http_session.post(url, json=payload) as response:
                if response.status == 200:
                    result = await response.json()
                    self.logger.info(
                        f"Successfully blocked IP {alert.src_ip}",
                        extra={
                            'alert_id': alert.alert_id,
                            'policy_id': policy.policy_id,
                            'action_id': result.get('action_id'),
                            'duration': duration
                        }
                    )
                else:
                    error_text = await response.text()
                    self.logger.error(
                        f"Failed to block IP {alert.src_ip}: HTTP {response.status}",
                        extra={
                            'alert_id': alert.alert_id,
                            'response_status': response.status,
                            'response_text': error_text
                        }
                    )
        except Exception as e:
            self.logger.error(
                f"Exception calling block-ip API: {e}",
                extra={'alert_id': alert.alert_id, 'src_ip': alert.src_ip}
            )
    
    async def _action_isolate_host(
        self,
        alert: Alert,
        action: Dict[str, Any],
        policy: Policy
    ):
        """
        Execute isolate_host action via backend API.
        
        Args:
            alert: Alert that triggered the action
            action: Action configuration
            policy: Policy that triggered the action
        """
        payload = {
            'host_id': alert.src_ip,
            'reason': f"Auto-isolated by policy '{policy.name}' - {alert.attack_type} detected (confidence={alert.confidence:.4f})"
        }
        
        if self.dry_run:
            self.logger.info(
                f"[DRY-RUN] Would isolate host {alert.src_ip}",
                extra={
                    'alert_id': alert.alert_id,
                    'policy_id': policy.policy_id,
                    'payload': payload
                }
            )
            return
        
        try:
            # Call backend API
            url = f"{self.backend_url}/api/v1/actions/isolate-host"
            async with self.http_session.post(url, json=payload) as response:
                if response.status == 200:
                    result = await response.json()
                    self.logger.info(
                        f"Successfully isolated host {alert.src_ip}",
                        extra={
                            'alert_id': alert.alert_id,
                            'policy_id': policy.policy_id,
                            'action_id': result.get('action_id')
                        }
                    )
                else:
                    error_text = await response.text()
                    self.logger.error(
                        f"Failed to isolate host {alert.src_ip}: HTTP {response.status}",
                        extra={
                            'alert_id': alert.alert_id,
                            'response_status': response.status,
                            'response_text': error_text
                        }
                    )
        except Exception as e:
            self.logger.error(
                f"Exception calling isolate-host API: {e}",
                extra={'alert_id': alert.alert_id, 'src_ip': alert.src_ip}
            )
    
    async def _action_log_only(self, alert: Alert, policy: Policy):
        """
        Execute log_only action (no external API call).
        
        Args:
            alert: Alert that triggered the action
            policy: Policy that triggered the action
        """
        self.logger.info(
            f"Policy '{policy.name}' matched (log only, no action taken)",
            extra={
                'alert_id': alert.alert_id,
                'policy_id': policy.policy_id,
                'src_ip': alert.src_ip,
                'attack_type': alert.attack_type,
                'severity': alert.severity,
                'confidence': alert.confidence
            }
        )
    
    def get_stats(self) -> Dict[str, int]:
        """Get policy engine statistics"""
        return self.stats.copy()


# Convenience function for creating Alert objects from API response
def alert_from_dict(data: Dict[str, Any]) -> Alert:
    """
    Create an Alert object from a dictionary (e.g., API response).
    
    Args:
        data: Dictionary containing alert fields
        
    Returns:
        Alert object
    """
    return Alert(
        alert_id=str(data.get('id', data.get('alert_id', str(uuid4())))),
        flow_id=data.get('flow_id', ''),
        src_ip=data.get('src_ip', ''),
        dst_ip=data.get('dst_ip', ''),
        src_port=data.get('src_port', 0),
        dst_port=data.get('dst_port', 0),
        protocol=data.get('protocol', 0),
        attack_type=data.get('attack_type', ''),
        severity=data.get('severity', ''),
        confidence=data.get('confidence', 0.0),
        model_name=data.get('model_name', ''),
        created_at=data.get('created_at', datetime.now(timezone.utc))
    )


# Example usage
async def main():
    """Example usage of PolicyEngine"""
    # Initialize engine
    engine = PolicyEngine(
        backend_url="http://localhost:8000",
        auth_token="your_jwt_token",
        redis_url="redis://localhost:6379",
        dry_run=True  # Test mode
    )
    
    await engine.initialize()
    
    try:
        # Create sample alert
        alert = Alert(
            alert_id=str(uuid4()),
            flow_id="test_flow_123",
            src_ip="192.168.1.100",
            dst_ip="10.0.0.1",
            src_port=54321,
            dst_port=80,
            protocol=6,
            attack_type="DDoS",
            severity="critical",
            confidence=0.96,
            model_name="ensemble_v1.0",
            created_at=datetime.now(timezone.utc)
        )
        
        # Evaluate alert
        matched = await engine.evaluate_alert(alert)
        print(f"Policy matched: {matched}")
        print(f"Stats: {engine.get_stats()}")
        
    finally:
        await engine.close()


if __name__ == '__main__':
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
    )
    asyncio.run(main())
