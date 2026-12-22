"""Start the stock Django admin with a private, disposable SQLite database."""
from pathlib import Path
import secrets

import django
from django.conf import settings

settings.configure(
    SECRET_KEY=secrets.token_urlsafe(32),
    ROOT_URLCONF=__name__,
    ALLOWED_HOSTS=['127.0.0.1'],
    STATIC_URL='/static/',
    INSTALLED_APPS=['django.contrib.' + app for app in
                    ('admin', 'auth', 'contenttypes', 'sessions', 'messages', 'staticfiles')],
    MIDDLEWARE=['django.contrib.sessions.middleware.SessionMiddleware',
                'django.middleware.csrf.CsrfViewMiddleware',
                'django.contrib.auth.middleware.AuthenticationMiddleware',
                'django.contrib.messages.middleware.MessageMiddleware'],
    TEMPLATES=[dict(BACKEND='django.template.backends.django.DjangoTemplates', APP_DIRS=True,
                    OPTIONS={'context_processors': ['django.template.context_processors.request',
                                                    'django.contrib.auth.context_processors.auth',
                                                    'django.contrib.messages.context_processors.messages']})],
    DATABASES={'default': dict(ENGINE='django.db.backends.sqlite3', NAME='admin.sqlite3',
                              OPTIONS={'timeout': 15, 'transaction_mode': 'IMMEDIATE'})},
)
django.setup()

from django.contrib import admin
from django.contrib.auth.models import Group, User, Permission
from django.contrib.staticfiles.handlers import StaticFilesHandler
from django.core.management import call_command
from django.core.servers.basehttp import ThreadedWSGIServer, WSGIRequestHandler
from django.core.wsgi import get_wsgi_application
from django.urls import path

urlpatterns = [path('admin/', admin.site.urls)]
call_command('migrate', verbosity=0, interactive=False)
password = secrets.token_urlsafe(24)
Path('password').write_text(password)
User.objects.create_superuser('operator', 'admin@example.test', password)
reader = User.objects.create_user('reader', password=password, is_staff=True)
reader.user_permissions.add(Permission.objects.get(codename='view_user'))
User.objects.bulk_create([
    User(username=f'member{i:04}', email=f'person{i:04}@example.test',
         first_name=f'Cohort{i % 50:02}', last_name=f'Family{i:04}', is_active=i % 4 != 0,
         is_staff=i % 5 == 0, password='!')
    for i in range(2500)
])
Group.objects.bulk_create([Group(name=f'Team {i:03}') for i in range(220)])
with ThreadedWSGIServer(('127.0.0.1', 0), WSGIRequestHandler) as server:
    server.set_app(StaticFilesHandler(get_wsgi_application()))
    Path('url.tmp').write_text(f'http://127.0.0.1:{server.server_port}')
    Path('url.tmp').rename('url')
    server.serve_forever()
