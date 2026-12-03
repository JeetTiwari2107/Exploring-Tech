FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html styles.css sw.js vaanix-mark.svg /usr/share/nginx/html/
COPY src/ /usr/share/nginx/html/src/
EXPOSE 8080
