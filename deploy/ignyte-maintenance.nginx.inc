# Included only in the ignyteactive.com HTTPS server block.
proxy_intercept_errors on;
error_page 502 503 504 =503 /_ignyte-maintenance.html;
location = /_ignyte-maintenance.html {
    internal;
    root /var/www/ignyte-maintenance;
    default_type text/html;
    add_header Cache-Control "no-store" always;
    add_header Retry-After "300" always;
    add_header X-Robots-Tag "noindex, nofollow" always;
}
