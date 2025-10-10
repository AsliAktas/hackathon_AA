from fastapi.testclient import TestClient
from app import main

client = TestClient(main.app)

email = 'user@example.com'
password = 'StrongPass123'

print('--- register ---')
resp = client.post('/auth/register', json={'email': email, 'password': password, 'display_name': 'Test'})
print('status', resp.status_code)
print(resp.json())

print('\n--- bad login ---')
resp2 = client.post('/auth/login', json={'email': email, 'password': 'WrongPass123'})
print('status', resp2.status_code)
print(resp2.text)

print('\n--- good login ---')
resp3 = client.post('/auth/login', json={'email': email, 'password': password})
print('status', resp3.status_code)
print(resp3.json())
