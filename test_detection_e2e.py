#!/usr/bin/env python3
"""
End-to-End Integration Test for Detection Worker

Tests the complete pipeline: Zeek logs → Detection → Alerts → Auto-block
"""

import time
import requests
import subprocess
import json
from pathlib import Path


class Colors:
    GREEN = '\033[0;32m'
    YELLOW = '\033[1;33m'
    RED = '\033[0;31m'
    BLUE = '\033[0;34m'
    NC = '\033[0m'


def print_test(name):
    print(f"\n{Colors.BLUE}TEST: {name}{Colors.NC}")


def print_pass(msg):
    print(f"{Colors.GREEN}✓ {msg}{Colors.NC}")


def print_fail(msg):
    print(f"{Colors.RED}✗ {msg}{Colors.NC}")


def print_info(msg):
    print(f"{Colors.YELLOW}ℹ {msg}{Colors.NC}")


def check_health():
    """Test 1: Check detection worker health"""
    print_test("Detection Worker Health Check")
    try:
        response = requests.get("http://localhost:8001/health", timeout=5)
        health = response.json()
        
        if health.get("status") == "healthy":
            print_pass(f"Worker is healthy")
        else:
            print_fail(f"Worker status: {health.get('status')}")
            
        print_info(f"Models loaded: {health.get('models_loaded')}")
        print_info(f"Flows processed: {health.get('flows_processed_total')}")
        print_info(f"Alerts created: {health.get('alerts_created_total')}")
        
        return health.get("status") == "healthy"
    except Exception as e:
        print_fail(f"Health check failed: {e}")
        return False


def check_prometheus_metrics():
    """Test 2: Check Prometheus metrics"""
    print_test("Prometheus Metrics")
    try:
        response = requests.get("http://localhost:8001/metrics", timeout=5)
        metrics = response.text
        
        required_metrics = [
            "idps_flows_processed_total",
            "idps_alerts_created_total",
            "idps_worker_health"
        ]
        
        for metric in required_metrics:
            if metric in metrics:
                print_pass(f"Metric {metric} present")
            else:
                print_fail(f"Metric {metric} missing")
                
        return all(m in metrics for m in required_metrics)
    except Exception as e:
        print_fail(f"Metrics check failed: {e}")
        return False


def inject_test_flow():
    """Test 3: Inject test flow into Zeek log"""
    print_test("Inject Test Flow")
    
    zeek_log = Path("/usr/local/zeek/spool/zeek/conn.log")
    
    if not zeek_log.exists():
        print_fail(f"Zeek log not found: {zeek_log}")
        return False
    
    # Craft a malicious-looking connection (DDoS pattern)
    test_line = (
        "1234567890.123456\t"  # ts
        "CTest123\t"  # uid
        "192.168.1.100\t"  # id.orig_h (source)
        "80\t"  # id.orig_p
        "10.0.0.1\t"  # id.resp_h (destination)
        "80\t"  # id.resp_p
        "tcp\t"  # proto
        "http\t"  # service
        "0.5\t"  # duration
        "1000\t"  # orig_bytes
        "500\t"  # resp_bytes
        "SF\t"  # conn_state
        "0\t"  # local_orig
        "0\t"  # local_resp
        "100\t"  # orig_pkts
        "50\t"  # resp_pkts
        "1500\t"  # orig_ip_bytes
        "750\n"  # resp_ip_bytes
    )
    
    try:
        with open(zeek_log, 'a') as f:
            f.write(test_line)
        print_pass("Test flow injected into Zeek log")
        return True
    except Exception as e:
        print_fail(f"Failed to inject flow: {e}")
        return False


def check_alert_created(timeout=15):
    """Test 4: Check if alert was created in database"""
    print_test("Alert Creation")
    print_info(f"Waiting up to {timeout}s for alert...")
    
    # Get JWT token
    try:
        login_response = requests.post(
            "http://localhost:8000/auth/login",
            json={"email": "admin@idps.local", "password": "admin123"}
        )
        token = login_response.json()["access_token"]
    except Exception as e:
        print_fail(f"Login failed: {e}")
        return False
    
    headers = {"Authorization": f"Bearer {token}"}
    
    # Poll for alert
    start_time = time.time()
    while time.time() - start_time < timeout:
        try:
            response = requests.get(
                "http://localhost:8000/alerts?page=1&page_size=10",
                headers=headers
            )
            alerts = response.json()
            
            # Check for recent alert from test IP
            for alert in alerts.get("items", []):
                if alert.get("src_ip") == "192.168.1.100":
                    print_pass(f"Alert created: {alert.get('attack_type')} (confidence: {alert.get('confidence')})")
                    return True
                    
        except Exception as e:
            pass
        
        time.sleep(1)
    
    print_fail("No alert created within timeout")
    return False


def check_auto_block():
    """Test 5: Check if IP was auto-blocked"""
    print_test("Auto-Block Verification")
    
    try:
        result = subprocess.run(
            ["sudo", "iptables", "-L", "INPUT", "-n"],
            capture_output=True,
            text=True,
            timeout=5
        )
        
        if "192.168.1.100" in result.stdout:
            print_pass("IP 192.168.1.100 is blocked in iptables")
            return True
        else:
            print_info("IP not auto-blocked (may not meet policy threshold)")
            return False
    except Exception as e:
        print_fail(f"iptables check failed: {e}")
        return False


def cleanup():
    """Cleanup: Remove test block"""
    print_test("Cleanup")
    try:
        subprocess.run(
            ["sudo", "iptables", "-D", "INPUT", "-s", "192.168.1.100", "-j", "DROP"],
            capture_output=True,
            timeout=5
        )
        print_pass("Cleanup complete")
    except:
        pass


def main():
    print(f"{Colors.BLUE}╔════════════════════════════════════════╗{Colors.NC}")
    print(f"{Colors.BLUE}║  IDPS Detection Worker E2E Test Suite ║{Colors.NC}")
    print(f"{Colors.BLUE}╚════════════════════════════════════════╝{Colors.NC}")
    
    results = []
    
    # Run tests
    results.append(("Health Check", check_health()))
    results.append(("Prometheus Metrics", check_prometheus_metrics()))
    results.append(("Inject Test Flow", inject_test_flow()))
    results.append(("Alert Creation", check_alert_created()))
    results.append(("Auto-Block", check_auto_block()))
    
    # Cleanup
    cleanup()
    
    # Summary
    print(f"\n{Colors.BLUE}═══════════════════════════════════════{Colors.NC}")
    print(f"{Colors.BLUE}TEST SUMMARY{Colors.NC}")
    print(f"{Colors.BLUE}═══════════════════════════════════════{Colors.NC}")
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for name, result in results:
        status = f"{Colors.GREEN}PASS{Colors.NC}" if result else f"{Colors.RED}FAIL{Colors.NC}"
        print(f"{name}: {status}")
    
    print(f"\n{Colors.BLUE}Results: {passed}/{total} tests passed{Colors.NC}")
    
    if passed == total:
        print(f"{Colors.GREEN}✓ All tests passed!{Colors.NC}")
        return 0
    else:
        print(f"{Colors.YELLOW}⚠ Some tests failed{Colors.NC}")
        return 1


if __name__ == "__main__":
    exit(main())
