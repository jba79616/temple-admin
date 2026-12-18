package tw.temple.admin;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    /** 測試用 postgres 最多 1 顆 CPU、512MB：Docker VM 只有 2 顆 CPU，不能讓測試把正式網站擠慢（見 docs/testing.md）。 */
    static final long CPU_NANOS = 1_000_000_000L;
    static final long MEMORY_BYTES = 512L * 1024 * 1024;

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgresContainer() {
        return new PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine"))
                .withLabel("tw.temple.test-env", "testcontainers")
                .withCreateContainerCmdModifier(cmd -> cmd.getHostConfig()
                        .withNanoCPUs(CPU_NANOS)
                        .withMemory(MEMORY_BYTES));
    }
}
