FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
ARG SERVICE=management
RUN CGO_ENABLED=0 go build -trimpath -o /service ./cmd/${SERVICE}
FROM alpine:3.21
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 nexusgrid && mkdir /data && chown nexusgrid:nexusgrid /data
COPY --from=build /service /service
USER nexusgrid
ENTRYPOINT ["/service"]
