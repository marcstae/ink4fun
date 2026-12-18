FROM alpine:3.24 AS download
ARG PB_VERSION=0.43.1
RUN apk add --no-cache curl ca-certificates unzip
WORKDIR /pb
RUN set -eu; case "$(uname -m)" in \
    x86_64) arch=amd64; hash=1e36956cd0bffa047fc62974cb42d190964eb33658952c9dbf9bd3aa3d5b3d2f ;; \
    aarch64) arch=arm64; hash=40ca5775a17bd2d8d92e5caac839e8e3a7e560043648dcb00f00bf6dc3ae80a0 ;; \
    *) exit 2 ;; esac; \
    curl -fsSL -o /tmp/pb.zip "https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${arch}.zip"; \
    echo "$hash  /tmp/pb.zip" | sha256sum -c -; unzip /tmp/pb.zip pocketbase; chmod 755 pocketbase

FROM alpine:3.24
WORKDIR /pb
RUN apk add --no-cache ca-certificates tzdata && mkdir pb_data && chown 1000:1000 pb_data
COPY --from=download /pb/pocketbase ./
COPY pb_migrations ./pb_migrations
COPY pb_hooks ./pb_hooks
RUN if [ ! -e pb_hooks/profile.json ]; then cp pb_hooks/profile.example.json pb_hooks/profile.json; fi && chmod -R a+rX pb_migrations pb_hooks
USER 1000:1000
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=4 CMD wget -qO- http://127.0.0.1:8090/api/health || exit 1
CMD ["/bin/sh","-ec","export LOVE_INTERNAL=$(cat /run/love/internal); test \"${#LOVE_INTERNAL}\" = 64; exec ./pocketbase serve --http=0.0.0.0:8090 --automigrate=false --dir=/pb/pb_data --hooksDir=/pb/pb_hooks --migrationsDir=/pb/pb_migrations >/dev/null"]
