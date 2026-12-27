package br.com.pedimova.masterdata.core.data;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import javax.sql.DataSource;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/*
 * The connections of the pool go from one request to the next. The account
 * named for a deletion ends with its transaction, or the history would blame
 * it for what someone else deletes later.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class DeletionAuthorTests {

	private static final String SESSION = "SELECT pg_backend_pid(), current_setting('pedimova.account_name', true)";

	@Autowired
	private DeletionAuthor author;

	@Autowired
	private DataSource dataSource;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@Test
	void namesTheAccountOnlyUntilTheEndOfTheTransaction() throws SQLException {
		int session = this.transaction.execute((status) -> {
			this.author.set("0190a1b2", "marina.duarte");
			assertThat(
					this.jdbc.sql("SELECT current_setting('pedimova.account_name', true)").query(String.class).single())
				.isEqualTo("marina.duarte");
			return this.jdbc.sql("SELECT pg_backend_pid()").query(Integer.class).single();
		});

		assertThat(accountLeftIn(session)).isNullOrEmpty();
	}

	// Takes connections from the pool, one after the other, until that one comes.
	private String accountLeftIn(int session) throws SQLException {
		List<Connection> taken = new ArrayList<>();
		try {
			while (true) {
				Connection connection = this.dataSource.getConnection();
				taken.add(connection);
				try (Statement statement = connection.createStatement();
						ResultSet result = statement.executeQuery(SESSION)) {
					result.next();
					if (result.getInt(1) == session) {
						return result.getString(2);
					}
				}
			}
		}
		finally {
			for (Connection connection : taken) {
				connection.close();
			}
		}
	}

}
